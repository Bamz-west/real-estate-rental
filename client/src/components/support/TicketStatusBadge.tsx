const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
  Open: { bg: "bg-blue-50 dark:bg-blue-950/50", text: "text-blue-700 dark:text-blue-300", dot: "bg-blue-500" },
  AwaitingAgent: { bg: "bg-amber-50 dark:bg-amber-950/50", text: "text-amber-700 dark:text-amber-300", dot: "bg-amber-500" },
  AwaitingUser: { bg: "bg-purple-50 dark:bg-purple-950/50", text: "text-purple-700 dark:text-purple-300", dot: "bg-purple-500" },
  InProgress: { bg: "bg-orange-50 dark:bg-orange-950/50", text: "text-orange-700 dark:text-orange-300", dot: "bg-orange-500" },
  Escalated: { bg: "bg-rose-50 dark:bg-rose-950/50", text: "text-rose-700 dark:text-rose-300", dot: "bg-rose-500" },
  Resolved: { bg: "bg-emerald-50 dark:bg-emerald-950/50", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  Closed: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

const priorityConfig: Record<string, { color: string }> = {
  Low: { color: "text-muted-foreground" },
  Medium: { color: "text-amber-600 dark:text-amber-400" },
  High: { color: "text-orange-600 dark:text-orange-400" },
  Urgent: { color: "text-rose-600 dark:text-rose-400" },
};

const statusLabels: Record<string, string> = {
  Open: "Open",
  AwaitingAgent: "Awaiting Agent",
  AwaitingUser: "Awaiting You",
  InProgress: "In Progress",
  Escalated: "Escalated",
  Resolved: "Resolved",
  Closed: "Closed",
};

export const TicketStatusBadge = ({ status }: { status: string }) => {
  const config = statusConfig[status] || statusConfig.Open;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${config.bg} ${config.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {statusLabels[status] || status}
    </span>
  );
};

export const TicketPriorityBadge = ({ priority }: { priority: string }) => {
  const config = priorityConfig[priority] || priorityConfig.Medium;
  return <span className={`text-xs font-semibold ${config.color}`}>{priority}</span>;
};

export { statusConfig, priorityConfig };
