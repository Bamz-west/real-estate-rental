import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  createTicket,
  getMyTickets,
  getTicketDetail,
  addReply,
  rateTicket,
  closeTicket,
  reopenTicket,
  getFaqArticles,
  getFaqArticle,
} from "../controllers/supportControllers";

const router = express.Router();

// FAQ — accessible to any authenticated user
router.get("/faq", authMiddleware(["tenant", "manager", "landlord", "admin"]), getFaqArticles);
router.get("/faq/:id", authMiddleware(["tenant", "manager", "landlord", "admin"]), getFaqArticle);

// Ticket operations — users and admins
router.post("/tickets", authMiddleware(["tenant", "manager", "landlord"]), createTicket);
router.get("/tickets/my", authMiddleware(["tenant", "manager", "landlord"]), getMyTickets);
router.get("/tickets/:id", authMiddleware(["tenant", "manager", "landlord", "admin"]), getTicketDetail);
router.post("/tickets/:id/replies", authMiddleware(["tenant", "manager", "landlord", "admin"]), addReply);
router.post("/tickets/:id/rate", authMiddleware(["tenant", "manager", "landlord"]), rateTicket);
router.post("/tickets/:id/close", authMiddleware(["tenant", "manager", "landlord", "admin"]), closeTicket);
router.post("/tickets/:id/reopen", authMiddleware(["tenant", "manager", "landlord"]), reopenTicket);

export default router;
