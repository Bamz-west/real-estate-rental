import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getNotifications,
  markAsRead,
  markAllRead,
  getUnreadNotificationCount,
} from "../controllers/notificationControllers";

const router = express.Router();

router.get("/", authMiddleware(["tenant", "manager"]), getNotifications);
router.get("/unread-count", authMiddleware(["tenant", "manager"]), getUnreadNotificationCount);
router.put("/read-all", authMiddleware(["tenant", "manager"]), markAllRead);
router.put("/:id/read", authMiddleware(["tenant", "manager"]), markAsRead);

export default router;
