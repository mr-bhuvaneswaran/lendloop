import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { CLAIM_LEASE_MS } from "../convex/automation";
import {
  verify,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from "../convex/lib/signing";
import {
  admin,
  day,
  drill,
  HTTP_SECRET,
  makeLate,
  person,
  setup,
  signedFetch,
  WEBHOOK_SECRET,
  type T,
} from "./helpers";

const HOOK = "https://n8n.example/webhook/lendloop-request";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("CONVEX_HTTP_SECRET", HTTP_SECRET);
  vi.stubEnv("N8N_WEBHOOK_SECRET", WEBHOOK_SECRET);
  vi.stubEnv("N8N_WEBHOOK_URL", HOOK);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function requested(t: T) {
  const [ana, ben] = [await person(t, "Ana"), await person(t, "Ben")];
  const toolId = await ana.mutation(api.tools.create, drill);
  const loanId = await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(1),
  });
  return { ana, ben, toolId, loanId };
}

async function late(t: T, daysLate = 2) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("ok")),
  );
  const scene = await requested(t);
  await scene.ana.mutation(api.loans.approve, { loanId: scene.loanId });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  await makeLate(t, scene.loanId, daysLate);
  return scene;
}

const events = (t: T) =>
  t.run((ctx) => ctx.db.query("automationEvents").collect());

test("the webhook is signed and carries only what the message needs", async () => {
  const t = setup();
  const fetchMock = vi.fn<
    (url: string, init: RequestInit) => Promise<Response>
  >(async () => new Response("ok"));
  vi.stubGlobal("fetch", fetchMock);
  const { loanId } = await requested(t);
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0]!;
  const headers = init.headers as Record<string, string>;
  expect(url).toBe(HOOK);
  expect(JSON.parse(init.body as string)).toEqual({
    key: `${loanId}:requested`,
    type: "requested",
    recipientName: "Ana",
    recipientEmail: "ana@example.com",
    toolName: drill.name,
    startDate: day(0),
    endDate: day(1),
  });
  expect(
    await verify(WEBHOOK_SECRET, {
      timestamp: headers[TIMESTAMP_HEADER]!,
      signature: headers[SIGNATURE_HEADER]!,
      method: "POST",
      path: "/webhook/lendloop-request",
      body: init.body as string,
    }),
  ).toBe(true);
});

test("a failing webhook is retried, then shown as failed", async () => {
  const t = setup();
  const fetchMock = vi.fn(async () => new Response("down", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  const { ben } = await requested(t);
  await t.finishAllScheduledFunctions(vi.runAllTimers);

  expect(fetchMock).toHaveBeenCalledTimes(5);
  const [request] = await ben.query(api.loans.listMyRequests, {});
  expect(request?.activity[0]?.status).toBe("failed");
});

test("retries stop once n8n has reported the message as sent", async () => {
  const t = setup();
  let calls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      calls++;
      const { key } = JSON.parse(init.body as string) as { key: string };
      await t.mutation(internal.automation.claim, { key });
      await t.mutation(internal.automation.report, { key, status: "sent" });
      return new Response("answer got lost", { status: 502 });
    }),
  );
  await requested(t);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(calls).toBe(1);
  expect((await events(t))[0]?.status).toBe("sent");
});

test("requests without a good signature are refused", async () => {
  const t = setup();
  const now = Math.floor(Date.now() / 1000);
  const attempts = [
    await t.fetch("/n8n/overdue", { method: "POST", body: "{}" }),
    await signedFetch(t, "/n8n/overdue", {}, { secret: "wrong" }),
    await signedFetch(
      t,
      "/n8n/overdue",
      {},
      {
        timestamp: String(now - 301),
      },
    ),
    await signedFetch(
      t,
      "/n8n/overdue",
      {},
      {
        signature: "0".repeat(64),
      },
    ),
  ];
  expect(attempts.map((r) => r.status)).toEqual([401, 401, 401, 401]);
  expect((await signedFetch(t, "/n8n/overdue", {})).status).toBe(200);
});

test("a signature for one path or body does not work for another", async () => {
  const request = {
    timestamp: String(Math.floor(Date.now() / 1000)),
    method: "POST",
    path: "/n8n/claim",
    body: "{}",
  };
  const { sign } = await import("../convex/lib/signing");
  const signature = await sign("s", request);
  expect(await verify("s", { ...request, signature })).toBe(true);
  for (const change of [
    { path: "/n8n/report" },
    { body: "{ }" },
    { method: "GET" },
  ]) {
    expect(await verify("s", { ...request, ...change, signature })).toBe(false);
  }
});

test("each late loan is reminded once a day, however often n8n runs", async () => {
  const t = setup();
  const { ben, loanId } = await late(t);

  const list = async () =>
    (await (await signedFetch(t, "/n8n/overdue", {})).json()).loans;
  const call = async (path: string, body: object) =>
    (await signedFetch(t, path, body)).json();

  const [reminder] = await list();
  expect(reminder).toEqual({
    key: `${loanId}:overdue:${day(0)}`,
    recipientName: "Ben",
    recipientEmail: "ben@example.com",
    toolName: drill.name,
    endDate: day(-2),
    daysLate: 2,
  });
  const { key } = reminder;
  expect(await call("/n8n/claim", { key })).toEqual({ result: "claimed" });
  expect(await call("/n8n/claim", { key })).toEqual({ result: "busy" });
  expect(await list()).toEqual([]);

  const sent = { key, status: "sent" };
  expect(await call("/n8n/report", sent)).toEqual({ result: "saved" });
  expect(await call("/n8n/report", sent)).toEqual({ result: "unchanged" });
  expect(await call("/n8n/claim", { key })).toEqual({ result: "done" });
  // A late "failed" can't undo a "sent".
  await call("/n8n/report", { key, status: "failed" });

  const [request] = await ben.query(api.loans.listMyRequests, {});
  const reminders = request?.activity.filter((a) => a.kind === "reminder");
  expect(reminders).toMatchObject([{ status: "sent" }]);

  vi.advanceTimersByTime(24 * 60 * 60 * 1000);
  expect(await list()).toHaveLength(1);
});

test("a failed or abandoned send can be tried again", async () => {
  const t = setup();
  await late(t);
  const { key } = (await (await signedFetch(t, "/n8n/overdue", {})).json())
    .loans[0];
  const claim = () => t.mutation(internal.automation.claim, { key });

  expect(await claim()).toBe("claimed");
  await t.mutation(internal.automation.report, { key, status: "failed" });
  expect(await claim()).toBe("claimed");
  vi.advanceTimersByTime(CLAIM_LEASE_MS + 1000);
  expect(await claim()).toBe("claimed");
});

test("a tool returned before the send gets no reminder", async () => {
  const t = setup();
  const { ana, loanId } = await late(t);
  const { key } = (await (await signedFetch(t, "/n8n/overdue", {})).json())
    .loans[0];
  await ana.mutation(api.loans.markReturned, { loanId });
  expect(await t.mutation(internal.automation.claim, { key })).toBe("done");
});

test("write-backs can't invent records", async () => {
  const t = setup();
  const { loanId } = await late(t);
  const post = (path: string, body: object) => signedFetch(t, path, body);
  const before = (await events(t)).length;

  for (const key of ["", "nope", "a:overdue:b", `${loanId}:hello:x`]) {
    expect(await (await post("/n8n/claim", { key })).json()).toEqual({
      result: "done",
    });
    expect((await post("/n8n/report", { key, status: "sent" })).status).toBe(
      404,
    );
  }
  expect(
    (await post("/n8n/report", { key: "x", status: "maybe" })).status,
  ).toBe(400);
  expect(await events(t)).toHaveLength(before);
});

test("a failed n8n run reaches the admin page once", async () => {
  const t = setup();
  const root = await admin(t);
  const failure = {
    executionId: "42",
    workflow: "Overdue reminders",
    node: "Fetch",
    message: "timeout",
  };
  await signedFetch(t, "/n8n/failure", failure);
  await signedFetch(t, "/n8n/failure", failure);
  expect(
    await root.query(api.automation.listFailuresForAdmin, {}),
  ).toMatchObject([failure]);
});
