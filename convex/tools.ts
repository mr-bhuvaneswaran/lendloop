import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import {
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireAdmin, requireUser } from "./lib/auth";
import { assertDate } from "./lib/dates";
import { changeLoanStatus } from "./lib/loanStatus";
import { cleanText } from "./lib/text";
import { toolCategory, toolCondition } from "./lib/validators";

const PAGE_LIMIT = 200;

const toolFields = {
  name: v.string(),
  category: toolCategory,
  condition: toolCondition,
  description: v.string(),
};

/** out: borrowed right now, booked: free now but promised, available: free */
const availability = v.union(
  v.literal("available"),
  v.literal("booked"),
  v.literal("out"),
);

const toolView = v.object({
  _id: v.id("tools"),
  ...toolFields,
  ownerName: v.string(),
  trustedLender: v.boolean(),
  isMine: v.boolean(),
  availability,
});

async function getAvailability(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  today: string,
): Promise<"available" | "booked" | "out"> {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", toolId).eq("status", "approved"),
    )
    .collect();
  // A late loan is still "approved" until it's returned, so it counts as out.
  if (approved.some((loan) => loan.startDate <= today)) return "out";
  return approved.length > 0 ? "booked" : "available";
}

function cleanFields(args: {
  name: string;
  description: string;
  category: Doc<"tools">["category"];
  condition: Doc<"tools">["condition"];
}) {
  return {
    name: cleanText("Name", args.name, 80),
    description: cleanText("Description", args.description, 500),
    category: args.category,
    condition: args.condition,
  };
}

async function requireOwnTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const user = await requireUser(ctx);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.removed) throw new ConvexError("That tool isn't listed.");
  if (tool.ownerId !== user._id) {
    throw new ConvexError("You can only change your own listings.");
  }
  return tool;
}

/** Hides a listing and declines the requests still waiting on it. */
async function hideListing(ctx: MutationCtx, tool: Doc<"tools">) {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) =>
      q.eq("toolId", tool._id).eq("status", "pending"),
    )
    .collect();
  for (const loan of pending) await changeLoanStatus(ctx, loan, "declined");
  await ctx.db.patch(tool._id, { removed: true });
}

/** Signed-out visitors get names and categories, and nothing else. */
export const listPublic = query({
  args: {},
  returns: v.array(
    v.object({ _id: v.id("tools"), name: v.string(), category: toolCategory }),
  ),
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed", (q) => q.eq("removed", false))
      .order("desc")
      .take(PAGE_LIMIT);
    const free = [];
    for (const { _id, name, category } of tools) {
      const approved = await ctx.db
        .query("loans")
        .withIndex("by_tool_status", (q) =>
          q.eq("toolId", _id).eq("status", "approved"),
        )
        .first();
      if (!approved) free.push({ _id, name, category });
    }
    return free;
  },
});

export const list = query({
  // The browser passes the date because a query that reads the clock
  // would not update when the day changes.
  args: { today: v.string(), category: v.optional(toolCategory) },
  returns: v.array(toolView),
  handler: async (ctx, { today, category }) => {
    assertDate(today);
    const user = await requireUser(ctx);
    const tools = await (
      category
        ? ctx.db
            .query("tools")
            .withIndex("by_removed_category", (q) =>
              q.eq("removed", false).eq("category", category),
            )
        : ctx.db
            .query("tools")
            .withIndex("by_removed", (q) => q.eq("removed", false))
    )
      .order("desc")
      .take(PAGE_LIMIT);

    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get(tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          ownerName: owner?.name ?? "Neighbor",
          trustedLender: owner?.trustedLender ?? false,
          isMine: tool.ownerId === user._id,
          availability: await getAvailability(ctx, tool._id, today),
        };
      }),
    );
  },
});

export const listMine = query({
  args: { today: v.string() },
  returns: v.array(
    v.object({ _id: v.id("tools"), ...toolFields, availability }),
  ),
  handler: async (ctx, { today }) => {
    assertDate(today);
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) =>
        q.eq("ownerId", user._id).eq("removed", false),
      )
      .order("desc")
      .take(PAGE_LIMIT);
    return await Promise.all(
      tools.map(async (tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        availability: await getAvailability(ctx, tool._id, today),
      })),
    );
  },
});

export const create = mutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await ctx.db.insert("tools", {
      ...cleanFields(args),
      ownerId: user._id,
      removed: false,
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  returns: v.null(),
  handler: async (ctx, { toolId, ...fields }) => {
    await requireOwnTool(ctx, toolId);
    await ctx.db.patch(toolId, cleanFields(fields));
    return null;
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const tool = await requireOwnTool(ctx, toolId);
    const approved = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", toolId).eq("status", "approved"),
      )
      .first();
    if (approved) {
      throw new ConvexError(
        "This tool is on loan or booked. Mark it returned first.",
      );
    }
    await hideListing(ctx, tool);
    return null;
  },
});

/** Works even while the tool is on loan: the loan itself keeps running. */
export const removeAsAdmin = mutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    await requireAdmin(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw new ConvexError("That tool isn't listed.");
    await hideListing(ctx, tool);
    return null;
  },
});
