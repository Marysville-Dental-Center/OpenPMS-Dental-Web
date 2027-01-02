// SPDX-License-Identifier: AGPL-3.0-or-later
// Premedication and the urgent note from answers that are held anyway: the newest counts, and an old one says nothing any more.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../api/client";
import { useUrgentAlerts, waitsFor } from "./alertsShown";
import { newMemory } from "./data";

let memory: QueryClient;
const asked: string[] = [];
beforeEach(() => {
  memory = newMemory();
  asked.length = 0;
  setSession({ SessionId: "s1", CsrfToken: "made up", User: { UserNum: 1, UserName: "Fran Dummy" } } as never);
  vi.stubGlobal("fetch", async (address: string) => {
    asked.push(new URL(address, "http://localhost").pathname);
    return Response.json({ PatNum: 912, Premed: true, MedUrgNote: "From the row" });
  });
});
afterEach(() => {
  setSession(null);
  vi.unstubAllGlobals();
});
function Words({ PatNum, asksAfter = null }: { PatNum: number | null; asksAfter?: number | null }) {
  const { alerts } = useUrgentAlerts(PatNum, asksAfter);
  return <output>{alerts ? alerts.map(({ name, text }) => `${name}:${text}`).join("|") || "none" : "unknown"}</output>;
}
const start = (PatNum: number | null = 912, asksAfter: number | null = null) =>
  render(
    <QueryClientProvider client={memory}>
      <Words PatNum={PatNum} asksAfter={asksAfter} />
    </QueryClientProvider>,
  );
const shown = () => screen.getByRole("status").textContent;
const family = ["getFamilyModule", { Path: { PatNum: 912 } }];
const day = ["getAppointmentPeriod", { Query: { DateFrom: "2027-05-04" } }];
const person = (Premed: boolean, MedUrgNote: string) => ({ PatNum: 912, Premed, MedUrgNote });
/** What is done to the memory, until the words have heard of it: they are told a moment later. */
const does = (change: () => void) =>
  act(async () => {
    change();
    await new Promise((done) => setTimeout(done, 5));
  });
const comes = (key: unknown[], data: object, updatedAt: number) =>
  does(() => void memory.setQueryData(key, { data, etag: null, asOf: null }, { updatedAt }));

test("nothing is held, nothing is said, and without leave nothing is asked for", async () => {
  start();
  expect(shown()).toBe("unknown");
  await act(async () => void (await new Promise((done) => setTimeout(done, 400))));
  expect(asked).toEqual([]);
});

test("the newest answer counts; once something has changed, one that nobody shows says nothing any more", async () => {
  start();
  await comes(day, { Patients: [person(true, " Old note ")] }, 1000);
  expect(shown()).toBe(":Premedicate|Med Urgent:Old note");
  await comes(family, { Family: { Members: [{ PatNum: 1, Premed: true }, person(false, "New note")] } }, 2000);
  expect(shown()).toBe("Med Urgent:New note");
  await does(() => void memory.invalidateQueries({ refetchType: "none" }));
  expect(shown()).toBe("unknown");
});

test("an answer without the two, and somebody else's, say nothing", async () => {
  start();
  await comes(family, { PatNum: 912 }, 500);
  await comes(day, {}, 600);
  expect(shown()).toBe("unknown");
  await comes(family, { Family: { Members: [{ PatNum: 912 }, { ...person(true, "Theirs"), PatNum: 913 }] } }, 1000);
  expect(shown()).toBe("unknown");
});

test("a read of the page's own that is on its way is waited for; the row is read only where that brings nothing", async () => {
  let comesNow = (_: object) => {};
  let fails = (_: Error) => {};
  const own = (key: unknown[]) =>
    void memory
      .fetchQuery({
        queryKey: key,
        retry: false,
        queryFn: () =>
          new Promise<object>((done, failed) => {
            comesNow = done;
            fails = failed;
          }),
      })
      .catch(() => {});
  const wait = () => act(async () => void (await new Promise((done) => setTimeout(done, 500))));
  own(family);
  start(912, 0);
  await wait();
  expect([shown(), asked]).toEqual(["unknown", []]);
  await act(async () =>
    comesNow({ data: { Family: { Members: [person(false, "Its own")] } }, etag: null, asOf: null }),
  );
  await waitFor(() => expect(shown()).toBe("Med Urgent:Its own"));
  await wait();
  expect(asked).toEqual([]);
  cleanup();

  memory = newMemory();
  own(family);
  start(912, 0);
  await wait();
  await act(async () => fails(new Error("no answer")));
  await waitFor(() => expect(shown()).toBe(":Premedicate|Med Urgent:From the row"));
  expect(asked).toEqual(["/api/v1/patients/912"]);
});

test("the row is kept: when something of the patient changes it is read again, and another patient has their own", async () => {
  const { rerender } = start(912, 0);
  await waitFor(() => expect(shown()).toBe(":Premedicate|Med Urgent:From the row"));
  await act(async () => void (await memory.invalidateQueries()));
  await waitFor(() => expect(asked).toHaveLength(2));
  expect(shown()).toBe(":Premedicate|Med Urgent:From the row");
  rerender(
    <QueryClientProvider client={memory}>
      <Words PatNum={913} asksAfter={0} />
    </QueryClientProvider>,
  );
  expect(shown()).toBe("unknown");
  await waitFor(() => expect(asked.at(-1)).toBe("/api/v1/patients/913"));
});

test("the page that has a read of its own is given time to begin it; the others ask at once", async () => {
  expect([waitsFor("family"), waitsFor("account")].every((one) => one > 1000)).toBe(true);
  expect([waitsFor("patient-appointments"), waitsFor("appointment"), waitsFor(undefined)]).toEqual([0, 0, 0]);
  start(912, 300);
  await act(async () => void (await new Promise((done) => setTimeout(done, 100))));
  expect([shown(), asked]).toEqual(["unknown", []]);
  // Its own comes late, but in time.
  await comes(family, { Family: { Members: [person(false, "Its own")] } }, 1000);
  await act(async () => void (await new Promise((done) => setTimeout(done, 400))));
  expect([shown(), asked]).toEqual(["Med Urgent:Its own", []]);
});

/** A part whose read begins while it is drawn. */
function Begins({ read }: { read: () => Promise<object> }) {
  if (!memory.getQueryState(family)) void memory.fetchQuery({ queryKey: family, queryFn: read });
  return null;
}
test("a read that begins while something else is drawn changes the words only afterwards", async () => {
  const told = vi.spyOn(console, "error").mockImplementation(() => {});
  let comesNow = (_: object) => {};
  const read = () => new Promise<object>((done) => (comesNow = done));
  const page = (isThere: boolean) => (
    <QueryClientProvider client={memory}>
      <Words PatNum={912} asksAfter={null} />
      {isThere && <Begins read={read} />}
    </QueryClientProvider>
  );
  const { rerender } = render(page(false));
  rerender(page(true));
  await act(async () => comesNow({ data: { Family: { Members: [person(true, "")] } }, etag: null, asOf: null }));
  await waitFor(() => expect(shown()).toBe(":Premedicate"));
  expect(told.mock.calls.map(([text]) => text)).toEqual([]);
  told.mockRestore();
});
