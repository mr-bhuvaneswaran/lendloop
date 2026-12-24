import { v, type Infer } from "convex/values";

export const role = v.union(v.literal("user"), v.literal("admin"));

export const toolCategory = v.union(
  v.literal("power-tools"),
  v.literal("hand-tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("other"),
);

export const toolCondition = v.union(
  v.literal("like-new"),
  v.literal("good"),
  v.literal("worn"),
);

export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const automationKind = v.union(
  v.literal("notification"),
  v.literal("reminder"),
);

export const notificationType = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
  v.literal("overdue"),
);

export const automationStatus = v.union(
  v.literal("queued"), // waiting for n8n to pick it up
  v.literal("claimed"), // n8n is sending it now
  v.literal("sent"),
  v.literal("failed"),
);

export type NotificationType = Infer<typeof notificationType>;
export type LoanStatus = Infer<typeof loanStatus>;
