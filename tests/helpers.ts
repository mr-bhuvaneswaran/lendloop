/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import {
  sign,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
} from "../convex/lib/signing";

const modules = import.meta.glob("../convex/**/*.*s");

export const HTTP_SECRET = "test-http-secret";
export const WEBHOOK_SECRET = "test-webhook-secret";

export function setup() {
  return convexTest(schema, modules);
}
export type T = ReturnType<typeof setup>;

export async function person(t: T, name: string) {
  const as = t.withIdentity({
    subject: name,
    tokenIdentifier: `clerk|${name}`,
    givenName: name,
    email: `${name.toLowerCase()}@example.com`,
  });
  await as.mutation(api.users.ensure, {});
  const me = await as.query(api.users.me, {});
  return Object.assign(as, { id: me!._id });
}
export type Person = Awaited<ReturnType<typeof person>>;

export async function admin(t: T, name = "Root") {
  const as = await person(t, name);
  await t.mutation(internal.users.setRole, { userId: as.id, role: "admin" });
  return as;
}

export function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

export const drill = {
  name: "Cordless drill",
  category: "power-tools" as const,
  condition: "good" as const,
  description: "18V, two batteries.",
};

/** Puts an approved loan in the past, which the public API won't allow. */
export async function makeLate(t: T, loanId: Id<"loans">, daysLate: number) {
  await t.run((ctx) =>
    ctx.db.patch(loanId, {
      startDate: day(-daysLate - 3),
      endDate: day(-daysLate),
    }),
  );
}

export async function signedFetch(
  t: T,
  path: string,
  body: unknown,
  overrides: { secret?: string; timestamp?: string; signature?: string } = {},
) {
  const text = JSON.stringify(body);
  const timestamp =
    overrides.timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature =
    overrides.signature ??
    (await sign(overrides.secret ?? HTTP_SECRET, {
      timestamp,
      method: "POST",
      path,
      body: text,
    }));
  return await t.fetch(path, {
    method: "POST",
    headers: { [TIMESTAMP_HEADER]: timestamp, [SIGNATURE_HEADER]: signature },
    body: text,
  });
}
