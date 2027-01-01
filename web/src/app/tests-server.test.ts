// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, vi } from "vitest";
import { takeRefused } from "./tests-server";

test("a save without the version that the server wants is refused, whatever server a test has", async () => {
  const heard: string[] = [];
  vi.stubGlobal("fetch", async (address: string) => {
    heard.push(address);
    return Response.json({});
  });
  const send = (address: string, method: string, headers = {}) => fetch(address, { method, headers });
  const refused = await send("/api/v1/claims/14/Delete", "POST");
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({
    code: "validation_failed",
    errors: { "If-Match": [{ code: "required" }] },
  });
  expect(heard).toEqual([]);
  await send("/api/v1/claims/14/Delete", "POST", { "If-Match": '"1"' });
  await send("/api/v1/claims/14/Edit", "GET");
  await send("/api/v1/claims/14/Edit", "GET");
  expect(heard).toHaveLength(3);
  takeRefused();
});

test("what is made new has no version yet: only the save of a stored one is refused", async () => {
  vi.stubGlobal("fetch", async () => Response.json({}));
  const save = (body: object) =>
    fetch("/api/v1/orthocases/Save", { method: "POST", body: JSON.stringify(body) }).then(({ status }) => status);
  const sums = { Fee: 1000, FeeInsPrimary: 0, FeePat: 1000, AllVisitsAmount: 800, VisitAmount: 100, DebondAmount: 200 };
  const whole = { PatNum: 1, ...sums, BandingDate: "2027-01-12", DebondDateExpected: "2028-01-12" };
  expect(await save(whole)).toBe(200);
  expect(await save({ ...whole, OrthoCaseNum: 7 })).toBe(400);
});

test("a time without its offset is refused, wherever the specification has one, and what only looks like one isn't", async () => {
  const heard: string[] = [];
  vi.stubGlobal("fetch", async (address: string) => {
    heard.push(address);
    return Response.json({});
  });
  const send = (address: string, body: object, method = "POST") =>
    fetch(address, { method, body: JSON.stringify(body), headers: { "If-Match": '"1"' } });
  const visit = (DateTimeService: unknown) =>
    send("/api/v1/orthocharts/Save", { PatNum: 1, Rows: [{ Cells: [] }, { DateTimeService, Cells: [] }] });
  const refused = await visit("2026-12-31T00:00:00");
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({
    code: "validation_failed",
    errors: [{ field: "Rows[1].DateTimeService", code: "invalid" }],
  });
  expect((await send("/api/v1/patients/9/Save", { Patient: { DateTimeDeceased: "2026-12-31T14:05:00" } })).status).toBe(
    400,
  );
  expect(heard).toEqual([]);
  // What was refused makes every other test red, whatever it looks at.
  expect(takeRefused()).toHaveLength(2);
  for (const time of [
    "2026-12-31T00:00:00-08:00",
    "2026-12-31T08:00:00Z",
    "2026-12-31T08:00:00.123+00:00",
    null,
    undefined,
  ])
    expect((await visit(time)).status).toBe(200);
  // A day alone is no time, and words are words.
  await send("/api/v1/patients/9/Save", { Patient: { Birthdate: "1990-12-31", AddrNote: "2026-12-31T14:05:00" } });
  expect(heard).toHaveLength(6);
});

test("one list for every copy of this module, as another file may have reset the modules before", async () => {
  vi.resetModules();
  const another = await import("./tests-server");
  another.refuseAsTheServer({ hasVersions: () => false });
  vi.stubGlobal("fetch", async () => Response.json({}));
  await fetch("/api/v1/patients/9/Save", { method: "POST", body: JSON.stringify({ Nonsense: 1 }) });
  expect(takeRefused()).toHaveLength(1);
  expect(another.takeRefused()).toEqual([]);
});
