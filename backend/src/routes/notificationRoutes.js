import express from "express";
import authMiddleware from "../middlewares/authMiddleware.js";
import roleMiddleware from "../middlewares/roleMiddleware.js";
import { getMyNotifications, markRead } from "../controllers/notificationController.js";

const router = express.Router();

router.get("/", authMiddleware, roleMiddleware("Admin", "Technician"), getMyNotifications);
router.patch("/mark-read", authMiddleware, roleMiddleware("Admin", "Technician"), markRead);

export default router;
