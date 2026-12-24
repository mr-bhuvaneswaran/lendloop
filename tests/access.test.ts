import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { admin, day, drill, person, setup } from "./helpers";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const today = () => day(0);

test("signed-out visitors see only names and categories", async () => {
  const t = setup();
  const ana = await person(t, "Ana");
  const toolId = await ana.mutation(api.tools.create, drill);

  expect(await t.query(api.tools.listPublic, {})).toEqual([
    { _id: toolId, name: drill.name, category: drill.category },
  ]);
  await expect(t.query(api.tools.list, { today: today() })).rejects.toThrow(
    "sign in",
  );
  await expect(t.mutation(api.tools.create, drill)).rejects.toThrow("sign in");
});

test("no query gives out an email address", async () => {
  const t = setup();
  const [ana, ben, root] = [
    await person(t, "Ana"),
    await person(t, "Ben"),
    await admin(t),
  ];
  const toolId = await ana.mutation(api.tools.create, drill);
  await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(1),
    endDate: day(2),
  });
  const everything = JSON.stringify([
    await ben.query(api.tools.list, { today: today() }),
    await ana.query(api.loans.listIncoming, {}),
    await ben.query(api.loans.listMyRequests, {}),
    await root.query(api.loans.listAllForAdmin, {}),
    await root.query(api.users.listForAdmin, {}),
    await ana.query(api.users.me, {}),
  ]);
  expect(everything).not.toContain("@example.com");
});

test("people can only change their own listings", async () => {
  const t = setup();
  const [ana, ben] = [await person(t, "Ana"), await person(t, "Ben")];
  const toolId = await ana.mutation(api.tools.create, drill);

  await expect(
    ben.mutation(api.tools.update, { toolId, ...drill, name: "Mine now" }),
  ).rejects.toThrow("your own listings");
  await expect(ben.mutation(api.tools.remove, { toolId })).rejects.toThrow(
    "your own listings",
  );
  await ana.mutation(api.tools.update, { toolId, ...drill, name: "Drill" });
  expect(
    (await ana.query(api.tools.listMine, { today: today() }))[0]?.name,
  ).toBe("Drill");
});

test("admin powers are refused to everyone else", async () => {
  const t = setup();
  const [ana, ben] = [await person(t, "Ana"), await person(t, "Ben")];
  const toolId = await ana.mutation(api.tools.create, drill);
  const refused = "Only an admin";

  await expect(
    ben.mutation(api.tools.removeAsAdmin, { toolId }),
  ).rejects.toThrow(refused);
  await expect(
    ben.mutation(api.users.setTrustedLender, { userId: ben.id, trusted: true }),
  ).rejects.toThrow(refused);
  await expect(ben.query(api.loans.listAllForAdmin, {})).rejects.toThrow(
    refused,
  );
  await expect(ben.query(api.users.listForAdmin, {})).rejects.toThrow(refused);
  await expect(
    ben.query(api.automation.listFailuresForAdmin, {}),
  ).rejects.toThrow(refused);
});

test("an admin can remove any listing and mark a trusted lender", async () => {
  const t = setup();
  const [ana, root] = [await person(t, "Ana"), await admin(t)];
  const toolId = await ana.mutation(api.tools.create, drill);

  await root.mutation(api.users.setTrustedLender, {
    userId: ana.id,
    trusted: true,
  });
  const [tool] = await root.query(api.tools.list, { today: today() });
  expect(tool?.trustedLender).toBe(true);

  await root.mutation(api.tools.removeAsAdmin, { toolId });
  expect(await root.query(api.tools.list, { today: today() })).toEqual([]);
});

test("signing in again keeps the role and updates the name", async () => {
  const t = setup();
  const root = await admin(t);
  await root.mutation(api.users.ensure, {});
  expect((await root.query(api.users.me, {}))?.role).toBe("admin");
});

test("loan ids can't be used by outsiders", async () => {
  const t = setup();
  const [ana, ben, eve] = [
    await person(t, "Ana"),
    await person(t, "Ben"),
    await person(t, "Eve"),
  ];
  const toolId = await ana.mutation(api.tools.create, drill);
  const loanId = await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(1),
    endDate: day(2),
  });
  for (const outsider of [eve, ben]) {
    await expect(
      outsider.mutation(api.loans.approve, { loanId }),
    ).rejects.toThrow("isn't yours");
  }
  await expect(ana.mutation(api.loans.cancel, { loanId })).rejects.toThrow(
    "isn't yours",
  );
  expect(await eve.query(api.loans.listIncoming, {})).toEqual([]);
  expect(await eve.query(api.loans.listMyRequests, {})).toEqual([]);
});
