import net from "net";
import pool from "../config/db.js";
import { captureSnapshot, extractGrayscaleFrame } from "./snapshotService.js";
import { notifyAdmins } from "./notificationService.js";

const TCP_TIMEOUT_MS = 4000;
const OBSTRUCTION_MEAN_THRESHOLD = 18;
const OBSTRUCTION_STD_THRESHOLD = 7;
const BLUR_LAPLACIAN_VAR_THRESHOLD = 45;

/**
 * Extracts host and port from stream_url (or falls back to ip_address:554).
 */
export const parseCameraEndpoint = (camera) => {
  if (camera?.stream_url) {
    try {
      const parsed = new URL(camera.stream_url);
      const defaultPort =
        parsed.protocol === "https:" ? 443 : parsed.protocol === "http:" ? 80 : 554;
      if (parsed.hostname) {
        return { host: parsed.hostname, port: Number(parsed.port) || defaultPort };
      }
    } catch {
      // Fall back to ip_address below if stream_url is not a standard URL
    }
  }
  if (camera?.ip_address) {
    return { host: camera.ip_address.trim(), port: 554 };
  }
  return null;
};

/**
 * Checks TCP reachability to the camera host:port.
 */
export const testTcpConnection = (host, port, timeoutMs = TCP_TIMEOUT_MS) =>
  new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let settled = false;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.on("connect", () => finish(true));
    socket.on("timeout", () => finish(false));
    socket.on("error", () => finish(false));
  });

/**
 * Analyzes a 160x120 raw grayscale buffer for Obstruction (dark/uniform frame)
 * or Blur (low Laplacian variance).
 */
export const analyzeGrayscaleFrame = (grayBuf, width = 160, height = 120) => {
  if (!grayBuf || grayBuf.length < width * height) return null;

  const total = width * height;
  let sum = 0;
  for (let i = 0; i < total; i++) {
    sum += grayBuf[i];
  }
  const mean = sum / total;

  let sqDiffSum = 0;
  for (let i = 0; i < total; i++) {
    const diff = grayBuf[i] - mean;
    sqDiffSum += diff * diff;
  }
  const stdDev = Math.sqrt(sqDiffSum / total);

  if (mean < OBSTRUCTION_MEAN_THRESHOLD || stdDev < OBSTRUCTION_STD_THRESHOLD) {
    return "Obstruction";
  }

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x;
      const lap =
        4 * grayBuf[idx] -
        grayBuf[idx - 1] -
        grayBuf[idx + 1] -
        grayBuf[idx - width] -
        grayBuf[idx + width];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  const lapMean = lapSum / count;
  const lapVariance = lapSqSum / count - lapMean * lapMean;

  if (lapVariance < BLUR_LAPLACIAN_VAR_THRESHOLD) {
    return "Blur";
  }

  return null;
};

/**
 * Runs connectivity check, snapshot capture, and frame analysis for a camera.
 */
export const checkCameraStream = async (camera) => {
  const endpoint = parseCameraEndpoint(camera);
  if (!endpoint) {
    return { connected: false, issueType: "Offline" };
  }

  const tcpReachable = await testTcpConnection(endpoint.host, endpoint.port);
  if (!tcpReachable) {
    return { connected: false, issueType: "Offline" };
  }

  const snap = await captureSnapshot(camera);
  if (!snap.captured) {
    // If ffmpeg is not installed on the host, rely on TCP reachability
    if (snap.ffmpegMissing) {
      return { connected: true, issueType: null };
    }
    return { connected: false, issueType: "Offline" };
  }

  const grayBuf = await extractGrayscaleFrame(snap.path);
  const issueType = grayBuf ? analyzeGrayscaleFrame(grayBuf) : null;

  return { connected: true, issueType };
};

/**
 * Applies health-check result to camera_issues, cameras, and triggers notifications
 * following Workflow Section 2 (with duplicate check).
 */
export const processCameraHealthCheck = async (camera, result) => {
  const effectiveIssue = !result?.connected ? "Offline" : result?.issueType || null;

  if (effectiveIssue) {
    const newStatus = effectiveIssue === "Offline" ? "Offline" : "Degraded";

    const [existing] = await pool.query(
      `SELECT id FROM camera_issues
       WHERE camera_id = ? AND issue_type = ? AND status IN ('active', 'linked')
       LIMIT 1`,
      [camera.id, effectiveIssue]
    );

    if (existing.length === 0) {
      const [insertRes] = await pool.query(
        `INSERT INTO camera_issues (camera_id, issue_type, status, detected_at)
         VALUES (?, ?, 'active', NOW())`,
        [camera.id, effectiveIssue]
      );

      await pool.query(
        `UPDATE cameras SET current_status = ?, status_updated_at = NOW() WHERE id = ?`,
        [newStatus, camera.id]
      );

      try {
        await notifyAdmins({
          message: `Camera ${camera.name} detected issue: ${effectiveIssue}`,
          meta: {
            type: "new_issue",
            reference_type: "camera_issue",
            reference_id: insertRes.insertId,
          },
        });
      } catch (err) {
        console.error("Failed to notify admins on new camera issue:", err);
      }
    } else if (camera.current_status !== newStatus) {
      await pool.query(
        `UPDATE cameras SET current_status = ?, status_updated_at = NOW() WHERE id = ?`,
        [newStatus, camera.id]
      );
    }

    return { cameraId: camera.id, status: newStatus, issueType: effectiveIssue };
  }

  await pool.query(
    `UPDATE camera_issues
     SET status = 'resolved', resolved_at = NOW()
     WHERE camera_id = ? AND status IN ('active', 'linked')`,
    [camera.id]
  );

  await pool.query(
    `UPDATE cameras SET current_status = 'Online', status_updated_at = NOW() WHERE id = ?`,
    [camera.id]
  );

  return { cameraId: camera.id, status: "Online", issueType: null };
};

export const runHealthCheckForCamera = async (cameraId) => {
  const [[camera]] = await pool.query(
    `SELECT * FROM cameras WHERE id = ? AND is_active = TRUE`,
    [cameraId]
  );
  if (!camera) return null;

  const result = await checkCameraStream(camera);
  return processCameraHealthCheck(camera, result);
};

export const runHealthCheckForAllCameras = async () => {
  const [cameras] = await pool.query(`SELECT * FROM cameras WHERE is_active = TRUE`);
  const results = [];
  for (const camera of cameras) {
    const result = await checkCameraStream(camera);
    const summary = await processCameraHealthCheck(camera, result);
    results.push(summary);
  }
  return results;
};
