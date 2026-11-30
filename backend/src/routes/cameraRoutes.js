import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import { getCameras, getCameraDetail, getCameraIssueHistory, getCameraSnapshot, streamCameraLive, createCamera, updateCamera, deleteCamera, triggerCameraHealthCheck } from "../controllers/cameraController.js";

const router = express.Router();

router.get("/", authMiddleware, roleMiddleware("Admin", "Technician"), getCameras);
router.get("/:id", authMiddleware, roleMiddleware("Admin", "Technician"), getCameraDetail);
router.get("/:id/issues", authMiddleware, roleMiddleware("Admin", "Technician"), getCameraIssueHistory);
router.get("/:id/snapshot", authMiddleware, roleMiddleware("Admin", "Technician"), getCameraSnapshot);
router.get("/:id/live", authMiddleware, roleMiddleware("Admin", "Technician"), streamCameraLive);
router.post("/", authMiddleware, roleMiddleware("Admin"), createCamera);
router.post("/:id/health-check", authMiddleware, roleMiddleware("Admin"), triggerCameraHealthCheck);
router.put("/:id", authMiddleware, roleMiddleware("Admin"), updateCamera);
router.delete("/:id", authMiddleware, roleMiddleware("Admin"), deleteCamera);


export default router;