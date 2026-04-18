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

router.get("/conversations", authMiddleware(["tenant", "manager"]), getConversations);
router.get("/conversations/:conversationId", authMiddleware(["tenant", "manager"]), getMessages);
router.post("/send", authMiddleware(["tenant", "manager"]), sendMessage);
router.post("/start", authMiddleware(["tenant", "manager"]), startPropertyConversation);
router.get("/unread", authMiddleware(["tenant", "manager"]), getUnreadCount);

export default router;
