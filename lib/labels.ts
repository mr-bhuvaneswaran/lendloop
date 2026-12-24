import type { Doc } from "@/convex/_generated/dataModel";

type Tool = Doc<"tools">;
type AutomationEvent = Doc<"automationEvents">;

export const categoryLabels: Record<Tool["category"], string> = {
  "power-tools": "Power tools",
  "hand-tools": "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  other: "Other",
};

export const conditionLabels: Record<Tool["condition"], string> = {
  "like-new": "Like new",
  good: "Good",
  worn: "Worn but works",
};

export const availabilityLabels = {
  available: "Available",
  booked: "Booked for later",
  out: "On loan",
} as const;

export const loanLabels: Record<Doc<"loans">["status"], string> = {
  pending: "Waiting for an answer",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  returned: "Returned",
};

const eventNames: Record<AutomationEvent["type"], string> = {
  requested: "Request notice",
  approved: "Approval notice",
  declined: "Decline notice",
  cancelled: "Cancellation notice",
  returned: "Return notice",
  overdue: "Reminder",
};

const eventStatus: Record<AutomationEvent["status"], string> = {
  queued: "waiting to send",
  claimed: "sending",
  sent: "sent",
  failed: "failed",
};

export function describeEvent(
  event: Pick<AutomationEvent, "type" | "status" | "updatedAt">,
  now: number,
): string {
  return `${eventNames[event.type]} ${eventStatus[event.status]} ${timeAgo(event.updatedAt, now)}`;
}

export function timeAgo(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
