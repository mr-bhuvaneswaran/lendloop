import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getCurrentUser, requireAdmin } from "./lib/auth";
import { role } from "./lib/validators";

/**
 * Creates or refreshes the caller's row from their verified Clerk token.
 * The role is never taken from the client or the token.
 */
export const ensure = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Please sign in first.");

    const name = identity.givenName ?? identity.name ?? "Neighbor";
    const email = identity.email;
    const existing = await getCurrentUser(ctx);

    if (!existing) {
      await ctx.db.insert("users", {
        authId: identity.tokenIdentifier,
        name,
        email,
        role: "user",
        trustedLender: false,
      });
    } else if (existing.name !== name || existing.email !== email) {
      await ctx.db.patch(existing._id, { name, email });
    }
    return null;
  },
});

export const me = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({ _id: v.id("users"), name: v.string(), role }),
  ),
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user && { _id: user._id, name: user.name, role: user.role };
  },
});

/** Admin only: everyone who has a listing or has signed in, without emails. */
export const listForAdmin = query({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("users"),
      name: v.string(),
      role,
      trustedLender: v.boolean(),
    }),
  ),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").order("desc").take(200);
    return users.map(({ _id, name, role, trustedLender }) => ({
      _id,
      name,
      role,
      trustedLender,
    }));
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    if (!(await ctx.db.get(userId))) throw new ConvexError("No such neighbor.");
    await ctx.db.patch(userId, { trustedLender: trusted });
    return null;
  },
});

/**
 * Not callable from a browser. Run it from the Convex dashboard or CLI:
 *   npx convex run users:setRole '{"userId":"...","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { userId: v.id("users"), role },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.userId, { role: args.role });
    return null;
  },
});
