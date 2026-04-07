"use client";

import { useParams } from "next/navigation";
import TicketDetail from "@/components/support/TicketDetail";

const ManagerTicketDetailPage = () => {
  const params = useParams();
  const ticketId = Number(params.id);

  return <TicketDetail ticketId={ticketId} backPath="/managers/support" />;
};

export default ManagerTicketDetailPage;
