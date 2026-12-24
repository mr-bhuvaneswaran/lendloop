import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { LoanStatus, NotificationType } from "./validators";

/**
 * Saves a notification in the same transaction as the change it is about,
 * then schedules the send. If the transaction rolls back, nothing is sent.
 */
export async function queueNotification(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  type: Exclude<NotificationType, "overdue">,
  recipientId: Id<"users">,
) {
  const eventId = await ctx.db.insert("automationEvents", {
    // A loan reaches each status once, so this key is unique per event.
    key: `${loanId}:${type}`,
    loanId,
    kind: "notification",
    type,
    recipientId,
    status: "queued",
    attempts: 0,
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.notifications.send, { eventId });
}

/** The person who didn't make the change is the one who needs to hear of it. */
export async function changeLoanStatus(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  status: Exclude<LoanStatus, "pending">,
) {
  await ctx.db.patch(loan._id, {
    status,
    ...(status === "returned" ? { returnedAt: Date.now() } : {}),
  });
  const recipientId = status === "cancelled" ? loan.ownerId : loan.borrowerId;
  await queueNotification(ctx, loan._id, status, recipientId);
}
