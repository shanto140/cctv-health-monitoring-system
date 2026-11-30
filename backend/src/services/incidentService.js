import pool from "../config/db.js";
import { createNotification, notifyAdmins } from "./notificationService.js";
import { runHealthCheckForCamera } from "./healthCheckService.js";

const notifySafely = async (fn) => {
  try {
    await fn();
  } catch (err) {
    console.error("Notification trigger failed:", err);
  }
};

export const createIncidentWithIssueLink = async ({ camera_id, camera_issue_id, issue_type, priority, description, technician_id }) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[cam]] = await conn.query(
      `SELECT id, name FROM cameras WHERE id = ? AND is_active = TRUE`,
      [camera_id]
    );
    if (!cam) throw new Error("CAMERA_NOT_FOUND");

    let linkedIssueId = camera_issue_id || null;

    if (linkedIssueId) {
      const [[issue]] = await conn.query(
        `SELECT status FROM camera_issues WHERE id = ? FOR UPDATE`,
        [linkedIssueId]
      );
      if (!issue) throw new Error("ISSUE_NOT_FOUND");
      if (issue.status === "linked") throw new Error("ISSUE_ALREADY_LINKED");

      const [linkResult] = await conn.query(
        `UPDATE camera_issues SET status = 'linked' WHERE id = ? AND status = 'active'`,
        [linkedIssueId]
      );
      if (linkResult.affectedRows === 0) {
        throw new Error("ISSUE_LINK_FAILED");
      }
    } else {
      const [issueResult] = await conn.query(
        `INSERT INTO camera_issues (camera_id, issue_type, status, detected_at)
         VALUES (?, ?, 'linked', NOW())`,
        [camera_id, issue_type]
      );
      linkedIssueId = issueResult.insertId;
    }

    const status = technician_id ? "Assigned" : "Open";

    const [result] = await conn.query(
      `INSERT INTO incidents
        (camera_id, camera_issue_id, status, priority, description, assigned_technician_id, assigned_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [camera_id, linkedIssueId, status, priority, description || null, technician_id, technician_id ? new Date() : null]
    );

    await conn.commit();

    if (technician_id) {
      await notifySafely(() =>
        createNotification({
          receiverId: Number(technician_id),
          receiverRole: "Technician",
          message: `New incident #${result.insertId} assigned (${cam.name})`,
          meta: { type: "incident_assigned", reference_type: "incident", reference_id: result.insertId },
        })
      );
    }

    return { id: result.insertId, camera_id, camera_issue_id: linkedIssueId, issue_type, status, priority, description, technician_id };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const getIncidentsList = async ({ page = 1, limit = 10, status = "", priority = "", cameraName = "" }) => {
  const offset = (page - 1) * limit;
  const conditions = [];
  const params = [];

  if (status) {
    conditions.push("i.status = ?");
    params.push(status);
  }
  if (priority) {
    conditions.push("i.priority = ?");
    params.push(priority);
  }
  if (cameraName) {
    conditions.push("c.name LIKE ?");
    params.push(`%${cameraName}%`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total 
     FROM incidents i 
     JOIN cameras c ON i.camera_id = c.id 
     ${whereClause}`,
    params
  );
  const total = countRows[0].total;

  const [rows] = await pool.query(
    `SELECT i.id, i.status, i.priority, i.created_at, 
            c.name AS camera_name, ci.issue_type
     FROM incidents i
     JOIN cameras c ON i.camera_id = c.id
     LEFT JOIN camera_issues ci ON i.camera_issue_id = ci.id
     ${whereClause}
     ORDER BY i.created_at DESC
     LIMIT ? OFFSET ?`,
    [...params, Number(limit), Number(offset)]
  );

  return {
    data: rows,
    page: Number(page),
    totalPages: Math.ceil(total / limit) || 1,
  };
};


export const getIncidentDetail = async (id) => {
  const [rows] = await pool.query(
    `SELECT 
        i.id, i.status, i.priority, i.description, i.remarks,
        i.created_at, i.assigned_at, i.completed_at,
        c.id AS camera_id, c.name AS camera_name, c.location AS camera_location, c.ip_address AS camera_ip,
        ci.issue_type,
        t.id AS technician_id, t.name AS technician_name, t.phone AS technician_phone, t.email AS technician_email
     FROM incidents i
     JOIN cameras c ON i.camera_id = c.id
     LEFT JOIN camera_issues ci ON i.camera_issue_id = ci.id
     LEFT JOIN technicians t ON i.assigned_technician_id = t.id
     WHERE i.id = ?`,
    [id]
  );

  if (rows.length === 0) {
    throw new Error("INCIDENT_NOT_FOUND");
  }
  return rows[0];
};

export const assignTechnicianToIncident = async (incidentId, technicianId) => {
  const [existing] = await pool.query(
    `SELECT i.status, c.name AS camera_name
     FROM incidents i
     JOIN cameras c ON c.id = i.camera_id
     WHERE i.id = ?`,
    [incidentId]
  );

  if (existing.length === 0) {
    throw new Error("INCIDENT_NOT_FOUND");
  }

  const currentStatus = existing[0].status;
  if (currentStatus !== "Open" && currentStatus !== "Rejected") {
    throw new Error("INVALID_STATUS_FOR_ASSIGN");
  }

  await pool.query(
    `UPDATE incidents 
     SET assigned_technician_id = ?, status = 'Assigned', remarks = NULL, assigned_at = NOW()
     WHERE id = ?`,
    [technicianId, incidentId]
  );

  await notifySafely(() =>
    createNotification({
      receiverId: Number(technicianId),
      receiverRole: "Technician",
      message: `You were assigned incident #${incidentId} (${existing[0].camera_name})`,
      meta: { type: "incident_assigned", reference_type: "incident", reference_id: Number(incidentId) },
    })
  );

  const [updated] = await pool.query(`SELECT * FROM incidents WHERE id = ?`, [incidentId]);
  return updated[0];
};


export const acceptIncidentById = async (incidentId, technicianId) => {
  const [existing] = await pool.query(
    `SELECT i.status, i.assigned_technician_id, c.name AS camera_name, t.name AS technician_name
     FROM incidents i
     JOIN cameras c ON c.id = i.camera_id
     LEFT JOIN technicians t ON t.id = i.assigned_technician_id
     WHERE i.id = ?`,
    [incidentId]
  );
  if (existing.length === 0) throw new Error("INCIDENT_NOT_FOUND");
 
  const incident = existing[0];
  if (incident.assigned_technician_id !== technicianId) {
    throw new Error("NOT_ASSIGNED_TO_YOU");
  }
  if (incident.status !== "Assigned") {
    throw new Error("INVALID_STATUS_FOR_ACCEPT");
  }
 
  await pool.query(`UPDATE incidents SET status = 'In Progress' WHERE id = ?`, [incidentId]);

  await notifySafely(() =>
    notifyAdmins({
      message: `${incident.technician_name || "Technician"} accepted incident #${incidentId} (${incident.camera_name})`,
      meta: { type: "incident_accepted", reference_type: "incident", reference_id: Number(incidentId) },
    })
  );
 
  const [updated] = await pool.query(`SELECT * FROM incidents WHERE id = ?`, [incidentId]);
  return updated[0];
};
 

export const rejectIncidentById = async (incidentId, technicianId, reason) => {
  if (!reason || !reason.trim()) {
    throw new Error("REASON_REQUIRED");
  }
 
  const [existing] = await pool.query(
    `SELECT i.status, i.assigned_technician_id, c.name AS camera_name, t.name AS technician_name
     FROM incidents i
     JOIN cameras c ON c.id = i.camera_id
     LEFT JOIN technicians t ON t.id = i.assigned_technician_id
     WHERE i.id = ?`,
    [incidentId]
  );
  if (existing.length === 0) throw new Error("INCIDENT_NOT_FOUND");
 
  const incident = existing[0];
  if (incident.assigned_technician_id !== technicianId) {
    throw new Error("NOT_ASSIGNED_TO_YOU");
  }
  if (!["Assigned", "In Progress"].includes(incident.status)) {
    throw new Error("INVALID_STATUS_FOR_REJECT");
  }
 
  await pool.query(
    `UPDATE incidents
     SET status = 'Rejected', remarks = ?
     WHERE id = ?`,
    [reason.trim(), incidentId]
  );

  await notifySafely(() =>
    notifyAdmins({
      message: `${incident.technician_name || "Technician"} rejected incident #${incidentId} (${incident.camera_name}): ${reason.trim()}`,
      meta: { type: "incident_rejected", reference_type: "incident", reference_id: Number(incidentId) },
    })
  );
 
  const [updated] = await pool.query(`SELECT * FROM incidents WHERE id = ?`, [incidentId]);
  return updated[0];
};
 
export const completeIncidentById = async (incidentId, technicianId, comment) => {
  const [existing] = await pool.query(
    `SELECT i.status, i.assigned_technician_id, i.camera_id, c.name AS camera_name, t.name AS technician_name
     FROM incidents i
     JOIN cameras c ON c.id = i.camera_id
     LEFT JOIN technicians t ON t.id = i.assigned_technician_id
     WHERE i.id = ?`,
    [incidentId]
  );
  if (existing.length === 0) throw new Error("INCIDENT_NOT_FOUND");
 
  const incident = existing[0];
  if (incident.assigned_technician_id !== technicianId) {
    throw new Error("NOT_ASSIGNED_TO_YOU");
  }
  if (incident.status !== "In Progress") {
    throw new Error("INVALID_STATUS_FOR_COMPLETE");
  }
 
  await pool.query(
    `UPDATE incidents
     SET status = 'Completed', remarks = ?, completed_at = NOW()
     WHERE id = ?`,
    [comment ? comment.trim() : null, incidentId]
  );

  await notifySafely(() =>
    notifyAdmins({
      message: `${incident.technician_name || "Technician"} completed incident #${incidentId} (${incident.camera_name})`,
      meta: { type: "incident_completed", reference_type: "incident", reference_id: Number(incidentId) },
    })
  );

   
  runHealthCheckForCamera(incident.camera_id).catch((err) =>
    console.error("Post-completion health check failed:", err)
  );
 
  const [updated] = await pool.query(`SELECT * FROM incidents WHERE id = ?`, [incidentId]);
  return updated[0];
};


export const getTechnicianIncidentsList = async ({ technicianId, page = 1, limit = 10, status = "" }) => {
  const offset = (page - 1) * limit;
  const conditions = ["i.assigned_technician_id = ?"];
  const params = [technicianId];
 
  if (status) {
    conditions.push("i.status = ?");
    params.push(status);
  }
 
  const whereClause = `WHERE ${conditions.join(" AND ")}`;
 
  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total FROM incidents i ${whereClause}`,
    params
  );
  const total = countRows[0].total;
 
  const [rows] = await pool.query(
    `SELECT i.id, i.status, i.priority, i.description, i.remarks,
            i.created_at, i.assigned_at, i.completed_at,
            c.name AS camera_name, c.location AS camera_location,
            ci.issue_type
     FROM incidents i
     JOIN cameras c ON i.camera_id = c.id
     LEFT JOIN camera_issues ci ON i.camera_issue_id = ci.id
     ${whereClause}
     ORDER BY
       CASE i.status WHEN 'Assigned' THEN 0 WHEN 'In Progress' THEN 1 ELSE 2 END,
       i.assigned_at DESC
     LIMIT ? OFFSET ?`,
    [...params, Number(limit), Number(offset)]
  );
 
  return {
    data: rows,
    page: Number(page),
    totalPages: Math.ceil(total / limit) || 1,
  };
};



