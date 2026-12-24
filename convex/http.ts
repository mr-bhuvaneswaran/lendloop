import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction, type ActionCtx } from "./_generated/server";
import { todayUtc } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/signing";

const MAX_BODY_BYTES = 10_000;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

/** Runs the handler only when the request carries a fresh, valid signature. */
function signed(
  handler: (ctx: ActionCtx, body: Record<string, unknown>) => Promise<Response>,
) {
  return httpAction(async (ctx, request) => {
    const secret = process.env.CONVEX_HTTP_SECRET;
    if (!secret) {
      console.error("CONVEX_HTTP_SECRET is not set");
      return json(503, { error: "not configured" });
    }
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) return json(413, { error: "too large" });

    const valid = await verify(secret, {
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
      method: request.method,
      path: new URL(request.url).pathname,
      body,
    });
    if (!valid) return json(401, { error: "invalid signature" });

    let parsed: unknown = {};
    try {
      if (body) parsed = JSON.parse(body);
    } catch {
      return json(400, { error: "invalid json" });
    }
    if (typeof parsed !== "object" || parsed === null) {
      return json(400, { error: "invalid json" });
    }
    return await handler(ctx, parsed as Record<string, unknown>);
  });
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

// Every route is a POST with a JSON body, so n8n needs one signing workflow.
const http = httpRouter();

http.route({
  path: "/n8n/overdue",
  method: "POST",
  handler: signed(async (ctx) =>
    json(200, {
      loans: await ctx.runQuery(internal.automation.listOverdue, {
        today: todayUtc(),
      }),
    }),
  ),
});

http.route({
  path: "/n8n/claim",
  method: "POST",
  handler: signed(async (ctx, { key }) => {
    if (typeof key !== "string") return json(400, { error: "key is required" });
    const result = await ctx.runMutation(internal.automation.claim, { key });
    return json(200, { result });
  }),
});

http.route({
  path: "/n8n/report",
  method: "POST",
  handler: signed(async (ctx, { key, status }) => {
    if (typeof key !== "string" || (status !== "sent" && status !== "failed")) {
      return json(400, { error: "key and status are required" });
    }
    const result = await ctx.runMutation(internal.automation.report, {
      key,
      status,
    });
    return json(result === "unknown" ? 404 : 200, { result });
  }),
});

http.route({
  path: "/n8n/failure",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const executionId = text(body.executionId, 100);
    if (!executionId) return json(400, { error: "executionId is required" });
    await ctx.runMutation(internal.automation.recordWorkflowFailure, {
      executionId,
      workflow: text(body.workflow, 200),
      node: text(body.node, 200),
      message: text(body.message, 300),
    });
    return json(200, { result: "saved" });
  }),
});

export default http;
