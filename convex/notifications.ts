import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, sign } from "./lib/signing";
import { notificationType } from "./lib/validators";

/** Waits between tries: about 15 s, 1 min, 5 min, then 20 min. */
const RETRY_DELAYS_MS = [15_000, 60_000, 300_000, 1_200_000];
const TIMEOUT_MS = 20_000;

/**
 * Exactly what the message needs, and no more. The other person's name,
 * the tool's description and every internal id except the key stay here.
 */
export const getPayload = internalQuery({
  args: { eventId: v.id("automationEvents") },
  returns: v.union(
    v.null(),
    v.object({
      key: v.string(),
      type: notificationType,
      recipientName: v.string(),
      recipientEmail: v.union(v.string(), v.null()),
      toolName: v.string(),
      startDate: v.string(),
      endDate: v.string(),
    }),
  ),
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    if (!event || event.status === "sent") return null;
    const loan = await ctx.db.get(event.loanId);
    const recipient = await ctx.db.get(event.recipientId);
    if (!loan || !recipient) return null;
    const tool = await ctx.db.get(loan.toolId);
    return {
      key: event.key,
      type: event.type,
      recipientName: recipient.name,
      recipientEmail: recipient.email ?? null,
      toolName: tool?.name ?? "a tool",
      startDate: loan.startDate,
      endDate: loan.endDate,
    };
  },
});

/** Calls the n8n webhook. n8n answers 2xx only once the message has gone. */
export const send = internalAction({
  args: { eventId: v.id("automationEvents") },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const payload = await ctx.runQuery(internal.notifications.getPayload, {
      eventId,
    });
    if (!payload) return null;

    let problem: string | null = null;
    try {
      const url = process.env.N8N_WEBHOOK_URL;
      const secret = process.env.N8N_WEBHOOK_SECRET;
      if (!url || !secret) throw new Error("n8n is not configured");

      const body = JSON.stringify(payload);
      const timestamp = String(Math.floor(Date.now() / 1000));
      const path = new URL(url).pathname;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: await sign(secret, {
            timestamp,
            method: "POST",
            path,
            body,
          }),
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) problem = `n8n answered ${response.status}`;
    } catch (error) {
      problem = error instanceof Error ? error.message : "unknown error";
    }

    if (problem) {
      // Logged without the payload, so no personal data lands in the logs.
      console.error(`Notification ${eventId} not delivered: ${problem}`);
      await ctx.runMutation(internal.notifications.recordFailure, { eventId });
    }
    return null;
  },
});

export const recordFailure = internalMutation({
  args: { eventId: v.id("automationEvents") },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    // n8n may have sent the message and only its answer got lost.
    if (!event || event.status === "sent") return null;
    const delay = RETRY_DELAYS_MS[event.attempts];
    await ctx.db.patch(eventId, {
      attempts: event.attempts + 1,
      updatedAt: Date.now(),
      ...(delay === undefined ? { status: "failed" as const } : {}),
    });
    if (delay !== undefined) {
      await ctx.scheduler.runAfter(delay, internal.notifications.send, {
        eventId,
      });
    }
    return null;
  },
});
