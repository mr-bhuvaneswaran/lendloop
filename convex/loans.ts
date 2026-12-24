import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireAdmin, requireUser } from "./lib/auth";
import { assertLoanRange, rangesOverlap, todayUtc } from "./lib/dates";
import { changeLoanStatus, queueNotification } from "./lib/loanStatus";
import {
  automationKind,
  automationStatus,
  loanStatus,
  notificationType,
} from "./lib/validators";

const PAGE_LIMIT = 200;

const activityView = v.object({
  _id: v.id("automationEvents"),
  kind: automationKind,
  type: notificationType,
  status: automationStatus,
  updatedAt: v.number(),
});

const loanView = v.object({
  _id: v.id("loans"),
  toolName: v.string(),
  otherPerson: v.string(),
  startDate: v.string(),
  endDate: v.string(),
  status: loanStatus,
  activity: v.array(activityView),
});

async function getActivity(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(5);
  return events.map(({ _id, kind, type, status, updatedAt }) => ({
    _id,
    kind,
    type,
    status,
    updatedAt,
  }));
}

async function toView(ctx: QueryCtx, loan: Doc<"loans">, other: Id<"users">) {
  const [tool, person, activity] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(other),
    getActivity(ctx, loan._id),
  ]);
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Removed tool",
    otherPerson: person?.name ?? "Neighbor",
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    activity,
  };
}

/** Finds an approved, unreturned loan that would clash with these dates. */
async function findClash(
  ctx: MutationCtx,
  toolId: Id<"tools">,
  range: { startDate: string; endDate: string },
) {
  const today = todayUtc();
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
  return approved.find((loan) =>
    // A late tool isn't back yet, so treat its loan as running through today.
    rangesOverlap(
      {
        startDate: loan.startDate,
        endDate: loan.endDate < today ? today : loan.endDate,
      },
      range,
    ),
  );
}

export const request = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
  },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const user = await requireUser(ctx);
    assertLoanRange(startDate, endDate, todayUtc());

    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw new ConvexError("That tool isn't listed.");
    if (tool.ownerId === user._id) {
      throw new ConvexError("This one is already yours.");
    }
    if (await findClash(ctx, toolId, { startDate, endDate })) {
      throw new ConvexError("The tool is already booked for those dates.");
    }
    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", toolId).eq("status", "pending"),
      )
      .collect();
    if (pending.some((loan) => loan.borrowerId === user._id)) {
      throw new ConvexError("You already have a request waiting on this tool.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: user._id,
      startDate,
      endDate,
      status: "pending",
    });
    await queueNotification(ctx, loanId, "requested", tool.ownerId);
    return loanId;
  },
});

/** Loads a loan and checks that the caller has the given part in it. */
async function requireLoan(
  ctx: MutationCtx,
  loanId: Id<"loans">,
  part: "owner" | "borrower",
  expected: Doc<"loans">["status"],
) {
  const user = await requireUser(ctx);
  const loan = await ctx.db.get(loanId);
  const personId = part === "owner" ? loan?.ownerId : loan?.borrowerId;
  // Same answer for "missing" and "not yours", so ids can't be probed.
  if (!loan || personId !== user._id) {
    throw new ConvexError("That request isn't yours to change.");
  }
  if (loan.status !== expected) {
    throw new ConvexError(`This request is already ${loan.status}.`);
  }
  return loan;
}

export const approve = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "owner", "pending");
    if (loan.endDate < todayUtc()) {
      throw new ConvexError("Those dates have passed. Decline it instead.");
    }
    if (await findClash(ctx, loan.toolId, loan)) {
      throw new ConvexError(
        "You already approved another loan for those dates.",
      );
    }
    await changeLoanStatus(ctx, loan, "approved");
    return null;
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "owner", "pending");
    await changeLoanStatus(ctx, loan, "declined");
    return null;
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "borrower", "pending");
    await changeLoanStatus(ctx, loan, "cancelled");
    return null;
  },
});

/** Only the lender can confirm a return, because they have the tool back. */
export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await requireLoan(ctx, loanId, "owner", "approved");
    await changeLoanStatus(ctx, loan, "returned");
    return null;
  },
});

export const listMyRequests = query({
  args: {},
  returns: v.array(loanView),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .order("desc")
      .take(PAGE_LIMIT);
    return await Promise.all(loans.map((l) => toView(ctx, l, l.ownerId)));
  },
});

export const listIncoming = query({
  args: {},
  returns: v.array(loanView),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .order("desc")
      .take(PAGE_LIMIT);
    return await Promise.all(loans.map((l) => toView(ctx, l, l.borrowerId)));
  },
});

export const listAllForAdmin = query({
  args: {},
  returns: v.array(v.object({ ...loanView.fields, ownerName: v.string() })),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(PAGE_LIMIT);
    return await Promise.all(
      loans.map(async (loan) => ({
        ...(await toView(ctx, loan, loan.borrowerId)),
        ownerName: (await ctx.db.get(loan.ownerId))?.name ?? "Neighbor",
      })),
    );
  },
});
