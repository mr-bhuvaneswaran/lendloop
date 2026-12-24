import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  automationKind,
  automationStatus,
  loanStatus,
  notificationType,
  role,
  toolCategory,
  toolCondition,
} from "./lib/validators";

export default defineSchema({
  // One row per signed-in person. `authId` is Clerk's token identifier.
  // `email` is only ever read by the notification code, never by a query.
  users: defineTable({
    authId: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role,
    trustedLender: v.boolean(),
  }).index("by_authId", ["authId"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: toolCategory,
    condition: toolCondition,
    description: v.string(),
    // Listings are hidden instead of erased, so past loans keep their history.
    removed: v.boolean(),
  })
    .index("by_removed", ["removed"])
    .index("by_removed_category", ["removed", "category"])
    .index("by_owner", ["ownerId", "removed"]),

  // Dates are calendar days in UTC, stored as YYYY-MM-DD, so they sort as text.
  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_status_endDate", ["status", "endDate"]),

  // Outbox and activity log in one. `key` makes every send and write-back
  // idempotent: one key can only ever have one row.
  automationEvents: defineTable({
    key: v.string(),
    loanId: v.id("loans"),
    kind: automationKind,
    type: notificationType,
    recipientId: v.id("users"),
    status: automationStatus,
    attempts: v.number(),
    updatedAt: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"]),

  // Written by the n8n error workflow, shown to admins.
  automationFailures: defineTable({
    executionId: v.string(),
    workflow: v.string(),
    node: v.string(),
    message: v.string(),
  }).index("by_executionId", ["executionId"]),
});
