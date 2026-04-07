"use client";

import { useParams } from "next/navigation";
import TicketDetail from "@/components/support/TicketDetail";

const TenantTicketDetailPage = () => {
  const params = useParams();
  const ticketId = Number(params.id);

  return <TicketDetail ticketId={ticketId} backPath="/tenants/support" />;
};

export default TenantTicketDetailPage;
