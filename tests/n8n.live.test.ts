// @vitest-environment node
/**
 * Runs the real backend functions against a real n8n. Skipped unless
 * N8N_LIVE_URL is set. See "Testing the workflows" in the README.
 */
import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import {
  admin,
  day,
  drill,
  HTTP_SECRET,
  makeLate,
  person,
  setup,
  WEBHOOK_SECRET,
  type T,
} from "./helpers";

const N8N = process.env.N8N_LIVE_URL;
const PORT = Number(process.env.LIVE_CONVEX_PORT ?? 3211);

describe.skipIf(!N8N)("with a running n8n", () => {
  let t: T;
  let server: Server;
  let failReports = 0;
  const calls: string[] = [];

  beforeAll(async () => {
    vi.stubEnv("CONVEX_HTTP_SECRET", HTTP_SECRET);
    vi.stubEnv("N8N_WEBHOOK_SECRET", WEBHOOK_SECRET);
    vi.stubEnv("N8N_WEBHOOK_URL", `${N8N}/webhook/lendloop-request`);
    t = setup();
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      calls.push(req.url!);
      if (req.url === "/n8n/report" && failReports > 0) {
        failReports--;
        res.writeHead(503).end("{}");
        return;
      }
      const answer = await t.fetch(req.url!, {
        method: req.method!,
        headers: req.headers as Record<string, string>,
        body: Buffer.concat(chunks).toString(),
      });
      res.writeHead(answer.status, { "content-type": "application/json" });
      res.end(await answer.text());
    });
    await new Promise<void>((done) => server.listen(PORT, done));
  });
  afterAll(() => {
    server?.close();
    vi.unstubAllEnvs();
  });

  const event = async (type: string) =>
    (await t.run((ctx) => ctx.db.query("automationEvents").collect())).find(
      (e) => e.type === type,
    );

  test("a request is signed, sent and written back", async () => {
    const [ana, ben] = [await person(t, "Ana"), await person(t, "Ben")];
    const toolId = await ana.mutation(api.tools.create, drill);
    const loanId = await ben.mutation(api.loans.request, {
      toolId,
      startDate: day(0),
      endDate: day(1),
    });
    await vi.waitFor(
      async () => expect((await event("requested"))?.status).toBe("sent"),
      { timeout: 20_000, interval: 200 },
    );

    // The answer can get lost: n8n retries the write-back by itself.
    failReports = 2;
    await ana.mutation(api.loans.approve, { loanId });
    await vi.waitFor(
      async () => expect((await event("approved"))?.status).toBe("sent"),
      { timeout: 30_000, interval: 200 },
    );
    expect(failReports).toBe(0);
    await makeLate(t, loanId, 3);
  }, 60_000);

  test("sending the same event again does nothing new", async () => {
    const existing = (await event("requested"))!;
    const before = calls.filter((c) => c === "/n8n/report").length;
    await t.run((ctx) => ctx.db.patch(existing._id, { status: "queued" }));
    const body = await t.query(internal.notifications.getPayload, {
      eventId: existing._id,
    });
    await t.run((ctx) => ctx.db.patch(existing._id, { status: "sent" }));
    const { sign } = await import("../convex/lib/signing");
    const timestamp = String(Math.floor(Date.now() / 1000));
    const text = JSON.stringify(body);
    const post = (signature: string) =>
      fetch(`${N8N}/webhook/lendloop-request`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lendloop-timestamp": timestamp,
          "x-lendloop-signature": signature,
        },
        body: text,
      });
    const good = await sign(WEBHOOK_SECRET, {
      timestamp,
      method: "POST",
      path: "/webhook/lendloop-request",
      body: text,
    });
    const answer = await post(good);
    expect([answer.status, await answer.json()]).toEqual([
      200,
      { result: "done" },
    ]);
    expect((await post("0".repeat(64))).status).toBe(401);
    expect(calls.filter((c) => c === "/n8n/report")).toHaveLength(before);
  }, 30_000);

  test("a late loan gets exactly one reminder", async () => {
    await vi.waitFor(
      async () => expect((await event("overdue"))?.status).toBe("sent"),
      { timeout: 40_000, interval: 500 },
    );
    const rounds = calls.filter((c) => c === "/n8n/overdue").length;
    await vi.waitFor(
      () =>
        expect(
          calls.filter((c) => c === "/n8n/overdue").length,
        ).toBeGreaterThan(rounds + 1),
      { timeout: 60_000, interval: 500 },
    );
    const events = await t.run((ctx) =>
      ctx.db.query("automationEvents").collect(),
    );
    expect(events.filter((e) => e.type === "overdue")).toHaveLength(1);
  }, 120_000);

  test("a message that can't be sent ends up on the admin page", async () => {
    const root = await admin(t);
    const cam = await person(t, "Cam");
    await t.run((ctx) => ctx.db.patch(cam.id, { email: undefined }));
    const toolId = await cam.mutation(api.tools.create, drill);
    const dee = await person(t, "Dee");
    await dee.mutation(api.loans.request, {
      toolId,
      startDate: day(0),
      endDate: day(1),
    });
    await vi.waitFor(
      async () =>
        expect(
          await root.query(api.automation.listFailuresForAdmin, {}),
        ).toMatchObject([{ workflow: "LendLoop: request notification" }]),
      { timeout: 30_000, interval: 300 },
    );
    const failed = await t.run((ctx) =>
      ctx.db.query("automationEvents").order("desc").first(),
    );
    expect(failed?.status).toBe("failed");
  }, 60_000);
});
