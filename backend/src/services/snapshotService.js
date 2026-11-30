import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SNAPSHOTS_DIR = path.resolve(__dirname, "../../uploads/snapshots");

const FFMPEG_BIN = process.env.FFMPEG_PATH || "ffmpeg";
const CAPTURE_TIMEOUT_MS = 10000;

export const getSnapshotPath = (cameraName) => {
  const safeName = path.basename(String(cameraName || "unknown"));
  return path.join(SNAPSHOTS_DIR, `${safeName}.jpg`);
};

 
export const buildFfmpegInputArgs = (streamUrl) =>
  String(streamUrl || "").startsWith("rtsp://")
    ? ["-rtsp_transport", "tcp", "-stimeout", "5000000"]
    : [];

export const captureSnapshot = async (camera) => {
  if (!camera?.stream_url || !camera?.name) {
    return { captured: false, reason: "MISSING_STREAM_OR_NAME" };
  }

  await fs.mkdir(SNAPSHOTS_DIR, { recursive: true });
  const finalPath = getSnapshotPath(camera.name);
  const tempPath = `${finalPath}.tmp.jpg`;

  const args = [
    ...buildFfmpegInputArgs(camera.stream_url),
    "-y",
    "-i",
    camera.stream_url,
    "-frames:v",
    "1",
    "-q:v",
    "2",
    tempPath,
  ];

  try {
    await execFileAsync(FFMPEG_BIN, args, { timeout: CAPTURE_TIMEOUT_MS });
    await fs.rename(tempPath, finalPath);
    return { captured: true, path: finalPath };
  } catch (err) {
    await fs.rm(tempPath, { force: true }).catch(() => {});
    if (err.code === "ENOENT") {
      return { captured: false, ffmpegMissing: true, reason: "FFMPEG_NOT_FOUND" };
    }
    return { captured: false, reason: err.message || "CAPTURE_FAILED" };
  }
};

 
export const extractGrayscaleFrame = async (imagePath, width = 160, height = 120) => {
  try {
    const { stdout } = await execFileAsync(
      FFMPEG_BIN,
      [
        "-v",
        "error",
        "-i",
        imagePath,
        "-vf",
        `scale=${width}:${height},format=gray`,
        "-f",
        "rawvideo",
        "pipe:1",
      ],
      { encoding: "buffer", timeout: 5000, maxBuffer: width * height * 2 }
    );
    return stdout && stdout.length >= width * height ? stdout : null;
  } catch {
    return null;
  }
};
