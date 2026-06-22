import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getConversations,
  getMessages,
  sendMessage,
  getUnreadCount,
  startPropertyConversation,
} from "../controllers/messageControllers";

const router = express.Router();

router.get("/conversations", authMiddleware(["tenant", "manager", "landlord"]), getConversations);
router.get("/conversations/:conversationId", authMiddleware(["tenant", "manager", "landlord"]), getMessages);
router.post("/send", authMiddleware(["tenant", "manager", "landlord"]), sendMessage);
router.post("/start", authMiddleware(["tenant", "manager", "landlord"]), startPropertyConversation);
router.get("/unread", authMiddleware(["tenant", "manager", "landlord"]), getUnreadCount);

export default router;
