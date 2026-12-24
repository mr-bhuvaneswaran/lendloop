import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
} from "./_generated/server";
import { requireAdmin } from "./lib/auth";
import { daysBetween } from "./lib/dates";

/** How long n8n has to finish a send before another run may take it over. */
export const CLAIM_LEASE_MS = 2 * 60 * 1000;
const REMINDER_LIMIT = 100;

/** One reminder per loan per day, whatever number of times n8n runs. */
function reminderKey(loanId: Id<"loans">, today: string) {
  return `${loanId}:overdue:${today}`;
}

/** Late loans that have not had today's reminder yet. */
export const listOverdue = internalQuery({
  args: { today: v.string() },
  returns: v.array(
    v.object({
      key: v.string(),
      recipientName: v.string(),
      recipientEmail: v.union(v.string(), v.null()),
      toolName: v.string(),
      endDate: v.string(),
      daysLate: v.number(),
    }),
  ),
  handler: async (ctx, { today }) => {
    const late = ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) =>
        q.eq("status", "approved").lt("endDate", today),
      );
    const reminders = [];
    for await (const loan of late) {
      const key = reminderKey(loan._id, today);
      const existing = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique();
      if (existing && existing.status !== "failed") continue;
      const borrower = await ctx.db.get(loan.borrowerId);
      const tool = await ctx.db.get(loan.toolId);
      if (!borrower) continue;
      reminders.push({
        key,
        recipientName: borrower.name,
        recipientEmail: borrower.email ?? null,
        toolName: tool?.name ?? "a tool",
        endDate: loan.endDate,
        daysLate: daysBetween(loan.endDate, today),
      });
      if (reminders.length === REMINDER_LIMIT) break;
    }
    return reminders;
  },
});

async function createReminder(ctx: MutationCtx, key: string) {
  const [rawId, type, day] = key.split(":");
  const loanId = ctx.db.normalizeId("loans", rawId ?? "");
  if (!loanId || type !== "overdue" || !day) return null;
  const loan = await ctx.db.get(loanId);
  // The tool may have come back between the list and the claim.
  if (!loan || loan.status !== "approved" || loan.endDate >= day) return null;
  const eventId = await ctx.db.insert("automationEvents", {
    key,
    loanId,
    kind: "reminder",
    type: "overdue",
    recipientId: loan.borrowerId,
    status: "queued",
    attempts: 0,
    updatedAt: Date.now(),
  });
  return await ctx.db.get(eventId);
}

/**
 * n8n asks before it sends. Only one run gets "claimed" for a key, so a retry
 * or a second run can't send the same message twice.
 *   claimed: go ahead and send
 *   done:    already sent, or no longer needed
 *   busy:    another run is sending it right now, so try again later
 */
export const claim = internalMutation({
  args: { key: v.string() },
  returns: v.union(v.literal("claimed"), v.literal("done"), v.literal("busy")),
  handler: async (ctx, { key }) => {
    const event =
      (await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("key", key))
        .unique()) ?? (await createReminder(ctx, key));
    if (!event || event.status === "sent") return "done";
    const leaseIsLive =
      event.status === "claimed" &&
      Date.now() - event.updatedAt < CLAIM_LEASE_MS;
    if (leaseIsLive) return "busy";
    await ctx.db.patch(event._id, { status: "claimed", updatedAt: Date.now() });
    return "claimed";
  },
});

/** Safe to repeat: "sent" is final, and a repeat changes nothing. */
export const report = internalMutation({
  args: {
    key: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
  },
  returns: v.union(
    v.literal("saved"),
    v.literal("unchanged"),
    v.literal("unknown"),
  ),
  handler: async (ctx, { key, status }) => {
    const event = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (!event) return "unknown";
    if (event.status === "sent" || event.status === status) return "unchanged";
    await ctx.db.patch(event._id, { status, updatedAt: Date.now() });
    return "saved";
  },
});

/** Called by the n8n error workflow, once per failed execution. */
export const recordWorkflowFailure = internalMutation({
  args: {
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    message: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationFailures")
      .withIndex("by_executionId", (q) => q.eq("executionId", args.executionId))
      .unique();
    if (!existing) await ctx.db.insert("automationFailures", args);
    return null;
  },
});

export const listFailuresForAdmin = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("automationFailures"),
      _creationTime: v.number(),
      executionId: v.string(),
      workflow: v.string(),
      node: v.string(),
      message: v.string(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return await ctx.db.query("automationFailures").order("desc").take(20);
  },
});
