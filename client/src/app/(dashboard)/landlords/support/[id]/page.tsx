"use client";

import { useParams } from "next/navigation";
import TicketDetail from "@/components/support/TicketDetail";

const LandlordTicketDetailPage = () => {
  const params = useParams();
  const ticketId = Number(params.id);

  return <TicketDetail ticketId={ticketId} backPath="/landlords/support" />;
};

export default LandlordTicketDetailPage;
