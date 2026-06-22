import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getNotifications,
  markAsRead,
  markAllRead,
  getUnreadNotificationCount,
} from "../controllers/notificationControllers";

const router = express.Router();

// All four handlers scope strictly by userCognitoId, so they are role-agnostic.
// Landlords and admins receive notifications (via tripleNotify) and must be
// able to read/clear them — previously they were locked out.
const NOTIFICATION_ROLES = ["tenant", "manager", "landlord", "admin"];

router.get("/", authMiddleware(NOTIFICATION_ROLES), getNotifications);
router.get("/unread-count", authMiddleware(NOTIFICATION_ROLES), getUnreadNotificationCount);
router.put("/read-all", authMiddleware(NOTIFICATION_ROLES), markAllRead);
router.put("/:id/read", authMiddleware(NOTIFICATION_ROLES), markAsRead);

export default router;
