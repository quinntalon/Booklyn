import { cn } from "@/lib/cn";

const STATUS_LABELS: Record<string, string> = {
  pending_payment: "Pending",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No-show",
  expired: "Expired",
};

export function bookingStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

export function BookingStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex flex-none items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase leading-none tracking-[0.06em]",
        status === "confirmed" && "bg-success/12 text-success",
        status === "completed" && "bg-panel-strong text-ink",
        (status === "cancelled" || status === "no_show") && "bg-danger/10 text-danger",
        (status === "pending_payment" || status === "expired") && "bg-panel text-muted",
        className,
      )}
    >
      {bookingStatusLabel(status)}
    </span>
  );
}
