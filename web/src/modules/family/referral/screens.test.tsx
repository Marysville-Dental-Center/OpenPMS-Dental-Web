// SPDX-License-Identifier: AGPL-3.0-or-later
// The referrals of a patient beside the family: changing one, a new one of each kind, the order, detaching, and what a colleague does meanwhile.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/family";
import { familyOf, person, rowsOf } from "../testing";
import type { Row } from "./referral";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const rows = rowsOf({
  prefs: { EasyNoClinics: "1", ShowFeatureEhr: "1", EasyHideDentalSchools: "1" },
  Referrals: [
    { ReferralNum: 191, LName: "Roadside Sign", FName: "", MName: "", Title: "", IsDoctor: false, IsHidden: false },
    { ReferralNum: 192, LName: "Pattern", FName: "Dan", MName: "", Title: "DMD", IsDoctor: true, IsHidden: false },
    { ReferralNum: 193, LName: "Gone", FName: "Old", MName: "", Title: "", IsDoctor: true, IsHidden: true },
  ],
  Providers: [
    { ProvNum: 91, Abbr: "DOC1", LName: "Test", FName: "Tom", IsHidden: false, ItemOrder: 0 },
    { ProvNum: 92, Abbr: "DOC2", LName: "Demo", FName: "Dora", IsHidden: false, ItemOrder: 1 },
  ],
  ProcedureCodes: [{ CodeNum: 5, ProcCode: "EX005", AbbrDesc: "RCT", TreatArea: "Tooth" }],
  Userods: [{ UserNum: 1, UserName: "Front Desk", ProvNum: null }],
});
const referral = (
  RefAttachNum: number,
  ReferralNum: number,
  RefType: Row["RefType"],
  more: Partial<Row> = {},
): Row => ({
  RefAttachNum,
  ReferralNum,
  PatNum: 912,
  ...(RefType && { RefType }),
  ItemOrder: RefAttachNum,
  RefDate: "2026-12-02",
  RefToStatus: "None",
  Note: "",
  IsTransitionOfCare: false,
  ProcNum: null,
  DateProcComplete: null,
  ProvNum: null,
  ETag: '"1"',
  ...more,
});

const clinics = { Enabled: false, IsRestricted: false, DefaultClinicNum: null, ClinicNums: [] };
let referrals: Row[];
let slips: Schemas["PatientReferrals"]["Slips"];
let permissions: string[];
let others: Record<string, (say: Say) => Response>;
let asked: { name: string; body?: Record<string, unknown>; headers: Headers }[];
type Say = (status: number, body?: unknown) => Response;

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  asked.push({ name, headers: new Headers(sent), ...(body && { body: JSON.parse(body) }) });
  const say: Say = (status, answer) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const other = others[name];
  if (other) return other(say);
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /auth/me")
    return say(200, { Permissions: permissions.map((PermType) => ({ PermType })), Clinics: clinics });
  if (name === "GET /referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "GET /familymodules/912") return say(200, familyOf({ RefAttaches: referrals }, [person(912, "Anna")]));
  if (name === "GET /patplans/Summary") return say(200, { PatNum: 912, Items: [] });
  if (name.startsWith("GET /popups") || name === "GET /payortypes" || name === "POST /patients/Search")
    return say(200, { Items: [] });
  if (name === "GET /patients/912/Referrals")
    return say(200, {
      PatNum: 912,
      RefAttaches: referrals,
      Procedures: [
        { ProcNum: 31, CodeNum: 5, ToothNum: "14", Surf: "", ToothRange: "", UnitQty: 1, UnitQtyType: "MultProcs" },
      ],
      Slips: slips,
      PriProv: 91,
      LastVisitProvNum: 92,
      Covers: [912],
    });
  return say(204);
}

class Stream extends EventTarget {
  close() {}
}

beforeEach(() => {
  asked = [];
  others = {};
  permissions = ["FamilyModule", "RefAttachAdd", "RefAttachDelete"];
  slips = [];
  referrals = [
    referral(1, 191, "RefFrom", { Note: "Saw the sign" }),
    referral(2, 192, "RefTo", { ProcNum: 31, ProvNum: 91, IsTransitionOfCare: true }),
  ];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const press = async (name: RegExp | string) => fireEvent.click(await screen.findByRole("button", { name }));
const field = (label: RegExp | string) => screen.findByLabelText(label) as Promise<HTMLInputElement>;
const type = async (label: RegExp | string, value: string) => {
  const one = await field(label);
  fireEvent.change(one, { target: { value } });
  fireEvent.blur(one);
};
const choose = (name: string) =>
  fireEvent.pointerDown(screen.getByRole("gridcell", { name }), { pointerType: "mouse", button: 0 });
const pick = async (label: RegExp, name: RegExp) => {
  fireEvent.click(await field(label));
  fireEvent.click(await screen.findByRole("option", { name }));
};
const note = "Patient note";
/** From the card on the page of the family; the first referral is open then. */
async function open() {
  window.history.replaceState(null, "", "/patients/912/family");
  render(<Frame />);
  const heading = await screen.findByRole("heading", { name: "Referrals", level: 2 });
  fireEvent.click(within(heading.closest("section") as HTMLElement).getByRole("button", { name: "Open" }));
  await screen.findByRole("grid", { name: "Referrals" });
}
const isClosed = () => waitFor(() => expect(screen.queryByRole("grid", { name: "Referrals" })).toBeNull());

test("the list says who and which procedure; of the one that is open only the change is sent, with its version", async () => {
  slips = [{ SheetNum: 4, DateTimeSheet: "2026-12-02T09:30:00", ReferralNum: 191 }];
  await open();
  expect((await field(note)).value).toBe("Saw the sign");
  expect(screen.getByRole("gridcell", { name: "Dan Pattern, DMD" })).toBeTruthy();
  expect(screen.getByRole("gridcell", { name: "#14- RCT" })).toBeTruthy();
  expect(
    screen
      .getByText(/^Referral slips:/)
      .querySelector("a")
      ?.getAttribute("href"),
  ).toMatch(/^\/forms\/\d+$/);
  // Only for one who was referred to somebody.
  expect(screen.queryByLabelText("Referring Provider")).toBeNull();
  expect(screen.queryByRole("button", { name: "Write letter" })).toBeNull();
  await expectNoAxeFaults();
  await type(note, "Saw it twice");
  await press("Save");
  await isClosed();
  const [save] = sent("PUT /refattaches/1");
  expect(save?.body).toEqual({ Note: "Saw it twice" });
  expect(save?.headers.get("If-Match")).toBe('"1"');
});

test("a new referral out begins today with who refers; a doctor makes it a transition of care", async () => {
  await open();
  others["POST /refattaches"] = (say) => say(201, referral(3, 192, "RefTo"));
  await press("Refer to");
  await screen.findByRole("heading", { name: /^New: / });
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain("Please select a referral first");
  fireEvent.click(await field(/^Name/));
  await screen.findByRole("option", { name: /Pattern/ });
  expect(screen.queryByRole("option", { name: /Gone/ })).toBeNull();
  fireEvent.click(screen.getByRole("option", { name: /Pattern/ }));
  await press("Save");
  await isClosed();
  const body = sent("POST /refattaches")[0]?.body;
  expect(body).toMatchObject({
    PatNum: 912,
    ReferralNum: 192,
    RefType: "RefTo",
    ProvNum: 92,
    IsTransitionOfCare: true,
  });
  expect(body?.RefDate).toMatch(/^\d{4}-\d\d-\d\d$/);
});

test("a referral out that the measure for the summary of care won't count is asked about; one from somebody isn't", async () => {
  await open();
  others["POST /refattaches"] = (say) => say(201, referral(3, 191, "RefTo"));
  await press("Refer to");
  await screen.findByRole("heading", { name: /^New: / });
  await pick(/^Name/, /Roadside/);
  await press("Save");
  const question = await screen.findByRole("dialog", { name: "EHR Measure Warning" });
  expect(question.textContent).toContain("not flagged as a transition of care");
  expect(question.textContent).not.toContain("referring provider");
  expect(sent("POST /refattaches")).toEqual([]);
  fireEvent.click(within(question).getByRole("button", { name: "Continue" }));
  await isClosed();
  expect(sent("POST /refattaches")).toHaveLength(1);
});

test("the source comes from the list of them all, also one that is added there, and what was typed stays", async () => {
  permissions.push("ReferralAdd", "ReferralEdit");
  await open();
  await type(note, "Saw it twice");
  const typed = await field(note);
  await press("Select Referral");
  await screen.findByRole("heading", { name: "Select Referral" });
  // The referral waits below as it is.
  expect(typed.closest("aside")?.hidden).toBe(true);
  await screen.findByText("2 results found");
  await expectNoAxeFaults();
  fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(typed.closest("aside")?.hidden).toBe(false));
  expect((await field(note)).value).toBe("Saw it twice");

  await press("Select Referral");
  choose((await screen.findByRole("gridcell", { name: "Pattern" })).textContent ?? "");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "OK" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  await press("OK");
  await screen.findByRole("heading", { name: "Dan Pattern, DMD" });
  expect(typed.isConnected && typed.value).toBe("Saw it twice");

  await press("Select Referral");
  await screen.findByRole("heading", { name: "Select Referral" });
  fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Add" }));
  await press("No, somebody else");
  await type(/^Last Name/, "Muster");
  others["POST /referrals"] = (say) => say(201, { ReferralNum: 194 });
  fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Save" }));
  await waitFor(() => expect(typed.closest("aside")?.hidden).toBe(false));
  expect(typed.isConnected && typed.value).toBe("Saw it twice");
  fireEvent.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Save" }));
  await isClosed();
  // Nothing was stored on the way, and the transition of care of one that was there isn't touched.
  expect(sent("PUT /refattaches/1").map((one) => one.body)).toEqual([{ ReferralNum: 194, Note: "Saw it twice" }]);
});

test("one moves up and down the list, and not past its ends", async () => {
  await open();
  others["POST /refattaches/1/Move"] = (say) => {
    referrals = referrals.toReversed();
    return say(200, referrals[1]);
  };
  const button = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
  expect(button("Up").getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(button("Down"));
  await waitFor(() => expect(button("Down").getAttribute("aria-disabled")).toBe("true"));
  expect(sent("POST /refattaches/1/Move")[0]?.body).toEqual({ Direction: "Down" });
  expect((await field(note)).value).toBe("Saw the sign");
});

test("another one is opened by choosing it, and Detach asks", async () => {
  await open();
  choose("Dan Pattern, DMD");
  await field("Referring Provider");
  await press("Detach");
  const question = await screen.findByRole("dialog", { name: "Detach Referral?" });
  fireEvent.click(within(question).getByRole("button", { name: "Detach" }));
  await isClosed();
  expect(sent("DELETE /refattaches/2")[0]?.headers.get("If-Match")).toBe('"1"');
});

test("a colleague was faster: what was typed stays over what is stored now, and the next save goes through", async () => {
  await open();
  await type(note, "Call them");
  others["PUT /refattaches/1"] = (say) => say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  referrals = [
    referral(1, 191, "RefFrom", { Note: "Mailed", RefToStatus: "Declined", ETag: '"2"' }),
    ...referrals.slice(1),
  ];
  await press("Save");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Somebody else has changed the same meanwhile: Note (theirs: Mailed)",
  );
  expect((await field(note)).value).toBe("Call them");
  delete others["PUT /refattaches/1"];
  await press("Save");
  await isClosed();
  const last = sent("PUT /refattaches/1").at(-1);
  expect([last?.body, last?.headers.get("If-Match")]).toEqual([{ Note: "Call them" }, '"2"']);
});

test("without the permission everything can be read, and the buttons say what is missing", async () => {
  permissions = ["FamilyModule"];
  await open();
  expect((await field(note)).readOnly).toBe(true);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  for (const name of [/^Refer to/, /^Detach/])
    expect(screen.getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
});

test("the slip of a referral leaves what was typed after one question, not two", async () => {
  await open();
  await type(note, "Made-up words");
  await press("Referral slip");
  const question = await screen.findByRole("dialog");
  fireEvent.click(within(question).getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect((await field(note)).value).toBe("Made-up words");
  await press("Referral slip");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(window.location.pathname).toBe("/forms/0"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
