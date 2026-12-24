import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import { day, drill, makeLate, person, setup, type T } from "./helpers";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function scene(t: T) {
  const [ana, ben, cam] = [
    await person(t, "Ana"),
    await person(t, "Ben"),
    await person(t, "Cam"),
  ];
  const toolId = await ana.mutation(api.tools.create, drill);
  return { ana, ben, cam, toolId };
}

test("a loan goes from request to approval to return", async () => {
  const t = setup();
  const { ana, ben, toolId } = await scene(t);
  const see = async () =>
    (await ben.query(api.tools.list, { today: day(0) }))[0]?.availability;

  const loanId = await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(3),
  });
  expect(await see()).toBe("available");
  await ana.mutation(api.loans.approve, { loanId });
  expect(await see()).toBe("out");
  await ana.mutation(api.loans.markReturned, { loanId });
  expect(await see()).toBe("available");
  await expect(
    ana.mutation(api.loans.markReturned, { loanId }),
  ).rejects.toThrow("already returned");
});

test("two loans can't overlap, but back-to-back dates are fine", async () => {
  const t = setup();
  const { ana, ben, cam, toolId } = await scene(t);
  const first = await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(1),
    endDate: day(3),
  });
  const second = await cam.mutation(api.loans.request, {
    toolId,
    startDate: day(3),
    endDate: day(5),
  });
  await ana.mutation(api.loans.approve, { loanId: first });
  await expect(
    ana.mutation(api.loans.approve, { loanId: second }),
  ).rejects.toThrow("already approved");
  await ana.mutation(api.loans.decline, { loanId: second });

  await expect(
    cam.mutation(api.loans.request, {
      toolId,
      startDate: day(2),
      endDate: day(4),
    }),
  ).rejects.toThrow("already booked");
  await cam.mutation(api.loans.request, {
    toolId,
    startDate: day(4),
    endDate: day(5),
  });
});

test("a tool that is late counts as out until it comes back", async () => {
  const t = setup();
  const { ana, ben, cam, toolId } = await scene(t);
  const loanId = await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(0),
    endDate: day(1),
  });
  await ana.mutation(api.loans.approve, { loanId });
  await makeLate(t, loanId, 4);

  const [tool] = await cam.query(api.tools.list, { today: day(0) });
  expect(tool?.availability).toBe("out");
  await expect(
    cam.mutation(api.loans.request, {
      toolId,
      startDate: day(0),
      endDate: day(1),
    }),
  ).rejects.toThrow("already booked");
  await expect(ana.mutation(api.tools.remove, { toolId })).rejects.toThrow(
    "on loan",
  );
});

test("bad dates and self-requests are refused", async () => {
  const t = setup();
  const { ana, ben, toolId } = await scene(t);
  const ask = (startDate: string, endDate: string) =>
    ben.mutation(api.loans.request, { toolId, startDate, endDate });

  await expect(ask(day(-1), day(1))).rejects.toThrow("has passed");
  await expect(ask(day(3), day(1))).rejects.toThrow("before the start");
  await expect(ask(day(1), day(31))).rejects.toThrow("up to 30 days");
  await expect(ask("2027-02-30", "2027-03-01")).rejects.toThrow("real date");
  await expect(
    ana.mutation(api.loans.request, {
      toolId,
      startDate: day(1),
      endDate: day(2),
    }),
  ).rejects.toThrow("already yours");

  await ask(day(1), day(2));
  await expect(ask(day(5), day(6))).rejects.toThrow("already have a request");
});

test("removing a listing declines the requests waiting on it", async () => {
  const t = setup();
  const { ana, ben, toolId } = await scene(t);
  await ben.mutation(api.loans.request, {
    toolId,
    startDate: day(1),
    endDate: day(2),
  });
  await ana.mutation(api.tools.remove, { toolId });
  const [request] = await ben.query(api.loans.listMyRequests, {});
  expect(request?.status).toBe("declined");
});
