// SPDX-License-Identifier: AGPL-3.0-or-later
// The page Eligibility as a person meets it: asking, reading the answer, taking lines over, the note and deleting. No payer is asked here.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import "../pages/eligibility";
import { familyOf, person, rowsOf } from "../testing";

giveSizes();
vi.setConfig({ testTimeout: 20_000 });

const first =
  "General Diagnostic DiagnosticXRay RoutinePreventive Restorative Endodontics Periodontics OralSurgery Crowns";
const categories = `${first} Orthodontics Prosthodontics MaxillofacialProsth Accident Adjunctive`.split(" ");
/** The ranges of the categories, where a test is about them. */
let spans: { CovCatNum: number; FromCode: string; ToCode: string }[] = [];
let HL7Defs: Made[] = [];
const listRows = (clearinghouse: string) =>
  rowsOf({
    HL7Defs: HL7Defs as never,
    CovSpans: spans as never,
    prefs: { EasyNoClinics: "1", InsurancePlansShared: "1", ClearinghouseDefaultEligibility: clearinghouse },
    CovCats: categories.map((EbenefitCat, at) => ({
      CovCatNum: at + 1,
      CovOrder: at,
      Description: EbenefitCat,
      EbenefitCat: EbenefitCat as "General",
      IsHidden: false,
    })),
    CodeGroups: [{ CodeGroupNum: 4, CodeGroupFixed: "Prophy", ProcCodes: "EX002", GroupName: "Cleaning" }],
    ProcedureCodes: [{ CodeNum: 31, ProcCode: "EX001", AbbrDesc: "Exam" }],
  });
const names = (PatNum: number, FName: string) => ({ PatNum, LName: "Sample", FName, MiddleI: "", Preferred: "" });

const start = `ISA*00*${" ".repeat(10)}*00*${" ".repeat(10)}*ZZ*${"EX".padEnd(15)}*ZZ*${"EX".padEnd(15)}*261201*0900*^*00501*000000001*0*T*:~`;
const subscriber = "ST*271*0001~HL*1**20*1~HL*2*1*21*1~HL*3*2*22*0~NM1*IL*1*SAMPLE*ANNA****MI*EX-777~";
const answerText = (body: string) => `${start}${subscriber}${body}SE*9*0001~`;
const usual = answerText(
  "EB*1*IND*30~EB*A*IND*25*****0.5~EB*A*IND*36*****0.5~EB*C*IND*30***23*75~EB*C*IND*30***29*10~EB*ZZ*IND*30~" +
    "EB*F*IND*41~DTP*304*D8*20260302~MSG*PROPHYLAXIS~",
);

type Say = (status: number, body?: unknown, etag?: string) => Response;
type Made = Record<string, unknown>;
let granted: string[];
let clearinghouse: string;
let plan: Made;
let planTag: string;
let message: string;
let etrans: Made;
let items: Made[];
let history: Made[];
let others: Record<string, (say: Say, body?: Made) => Response | Promise<Response>>;
let asked: { name: string; body?: Made; headers: Headers }[];

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Front Desk" },
  EndsAt: "2027-03-10T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const coverage = {
  PatPlan: { PatPlanNum: 9, PatNum: 912, Ordinal: 1, Relationship: "Self", IsPending: false, PatID: "" },
  InsSub: {
    InsSubNum: 3,
    PlanNum: 5,
    Subscriber: 912,
    SubscriberID: "EX-777",
    SubscNote: "Card copied",
    DateTerm: null,
  },
  InsPlan: { PlanNum: 5, GroupName: "Sample PPO", GroupNum: "1001", CarrierNum: 2 },
  Carrier: { CarrierNum: 2, CarrierName: "Test Insurance", ElectID: "EX001", IsCoinsuranceInverted: false },
};

async function serve(address: string, { method = "GET", body, headers: sent }: RequestInit & { body?: string }) {
  const url = new URL(address, "http://x");
  const name = `${method} ${url.pathname.replace("/api/v1", "")}`;
  const given = body ? JSON.parse(body) : undefined;
  asked.push({ name, headers: new Headers(sent), ...(given && { body: given }) });
  const say: Say = (status, answer, etag = '"1"') =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status,
      headers: { "Content-Type": "application/json", ETag: etag },
    });
  const wanted = new Headers(sent).get("Openpms-Screen")?.split("?")[0];
  if (wanted && wanted !== "getFamilyModule")
    return say(400, { title: "This save doesn't answer with that screen", status: 400, code: "bad_request" });
  const other = others[name];
  if (other) return other(say, given);
  if (name === "GET /app/session") return say(200, session);
  if (name === "GET /capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (name === "GET /auth/me") return say(200, { Permissions: granted.map((PermType) => ({ PermType })) });
  const rows = listRows(clearinghouse);
  if (name === "GET /referencedata")
    return say(200, {
      Items: (url.searchParams.get("Lists") ?? "")
        .split(",")
        .map((Name) => ({ Name, Version: "1", Rows: rows[Name as keyof typeof rows] ?? [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (name === "GET /familymodules/912")
    return say(
      200,
      familyOf({ Insurance: [{ PatNum: 912, Items: [coverage] }] } as never, [person(912, "Anna"), person(913, "Ben")]),
    );
  if (name === "GET /insplans/5/Edit") return say(200, plan, planTag);
  if (name === "GET /insplans/5/BenefitRequests") return say(200, { Items: items, Covers: [912] });
  if (name === "GET /etranss/70/Edit")
    return say(200, {
      Etrans: etrans,
      Ack: message ? { EtransNum: 71, Etype: "BenefitResponse271", MessageText: message, ETag: '"ack"' } : null,
      BenefitAnswer: {
        SubscriberDates: [{ Qualifier: "347", DateFrom: "2099-12-31", DateTo: null }],
        IsGroupNumMatch: true,
      },
      Covers: [912],
    });
  if (name === "GET /procedurelogs/InsuranceHistory/Edit")
    return say(200, { PatNum: 912, InsSubNum: 3, PlanNum: 5, Subscriber: null, Rows: history, Covers: [912] });
  if (name === "POST /patients/Search") return say(200, { Items: [], HasMore: false });
  if (name === "POST /insplans/Save")
    return say(200, { Edit: plan, Written: "Update", PatNumsRecomputed: [912], SetBillingType: null, Warnings: [] });
  if (name === "POST /procedurelogs/InsuranceHistory/Save") return say(200, { Warnings: [] });
  return say(204);
}

class Stream extends EventTarget {
  close() {}
}

const yearly = { CoverageLevel: "Individual", TimePeriod: "CalendarYear" };
const benefits = [
  {
    BenefitNum: 1,
    BenefitType: "CoInsurance",
    CoverageLevel: "None",
    CovCatNum: 5,
    Percent: 80,
    TimePeriod: "CalendarYear",
  },
  { BenefitNum: 2, BenefitType: "Limitations", MonetaryAmt: 1000, ...yearly },
  { BenefitNum: 3, BenefitType: "Deductible", MonetaryAmt: 75, ...yearly },
];
const request = { EtransNum: 70, Etype: "BenefitInquiry270", Note: "", PatNum: null, PatientName: null };
beforeEach(() => {
  spans = [];
  asked = [];
  others = {};
  clearinghouse = "23";
  message = usual;
  planTag = '"plan 1"';
  plan = {
    Plan: coverage.InsPlan,
    Carrier: coverage.Carrier,
    Benefits: benefits,
    SubstitutionLinks: [],
    InsSub: coverage.InsSub,
    PatPlan: coverage.PatPlan,
    OtherSubscriptionCount: 2,
    OtherSubscribers: { Count: 2, Items: [], HasMore: false },
    Subscriber: names(912, "Anna"),
    SubscriberFamily: [names(912, "Anna")],
    Patient: names(912, "Anna"),
    Adjustments: [],
    DateLastBenefitRequest: null,
    Covers: [912],
  };
  etrans = {
    EtransNum: 70,
    Etype: "BenefitInquiry270",
    PatNum: null,
    PlanNum: 5,
    InsSubNum: 3,
    Note: "Normal 271 response.",
    DateTimeTrans: "2026-12-01T09:00:00",
    ETag: '"request 1"',
    MessageText: "",
  };
  items = [request];
  history = [
    {
      CodeGroupNum: 4,
      Quadrant: "",
      Description: "Cleaning",
      HistProcCode: "EX002",
      HasValidHistProcCode: true,
      Dates: [{ ProcNum: 61, ProcDate: "2025-03-02", ProcStatus: "EO" }],
    },
  ];
  granted = ["FamilyModule", "InsPlanEdit", "PatientDOBView", "PatientSSNView"];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
  setSession(null);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sent = (name: string) => asked.filter((one) => one.name === name);
const open = (address = "/patients/912/eligibility") => {
  window.history.replaceState(null, "", address);
  render(<Frame />);
};
const button = (name: RegExp | string) => screen.findByRole("button", { name });
const press = async (name: RegExp | string) => fireEvent.click(await button(name));
const box = (name: RegExp) => screen.findByRole("checkbox", { name }) as Promise<HTMLInputElement>;
const tick = async (name: RegExp) => fireEvent.click(await box(name));
const line = async (name: RegExp) => (await box(name)).closest("tr") as HTMLTableRowElement;
const planSaves = () => sent("POST /insplans/Save");
const visitSaves = () => sent("POST /procedurelogs/InsuranceHistory/Save");

test("the answer stands beside the plan with nothing ticked, and no payer was asked", async () => {
  open();
  const fillings = await line(/Restorative/);
  expect(fillings.textContent).toMatch(/80%.*50%/);
  const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
  expect(boxes.some((one) => one.checked)).toBe(false);
  // The deductible is the plan's already: it has no box.
  expect(screen.getByText("As in the plan")).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: /Deductible/ })).toBeNull();
  expect(screen.getByRole("table", { name: "Left and used" }).textContent).toContain("Remaining");
  expect(screen.getByRole("table", { name: "Not read" }).textContent).toContain("EB*ZZ*IND*30");
  expect((await button("Save")).getAttribute("aria-disabled")).toBe("true");
  expect(sent("POST /etranss/Eligibility")).toHaveLength(0);
  // Who it is stands on the page and never in its address or title.
  expect(document.title + window.location.href).not.toMatch(/Anna|Sample|EX-777/);
  await expectNoAxeFaults(document.body);
});

test("where the other program has the families an answer is read; asking and saving go only from Insurance Verification", async () => {
  HL7Defs = [{ HL7DefNum: 1, IsEnabled: true, InternalType: "HL7v2_6", ShowDemographics: "Hide" }];
  const isOff = async (name: string) => (await button(name)).getAttribute("aria-disabled");
  const way = async () => (await screen.findByRole("link", { name: "Open the plan" })).getAttribute("href");
  try {
    open();
    await tick(/Restorative/);
    expect([await isOff("Request benefits"), await isOff("Save")]).toEqual(["true", "true"]);
    expect(await way()).toBe("/insurance/plans/5?patplan=9");
    cleanup();
    open("/patients/912/eligibility?patplan=9&from=verification");
    await tick(/Restorative/);
    expect([await isOff("Request benefits"), await isOff("Save")]).toEqual([null, null]);
    expect(await way()).toBe("/insurance/plans/5?patplan=9&from=verification");
  } finally {
    HL7Defs = [];
  }
});

test("a ticked line takes the place of the plan's one, in the version that was shown", async () => {
  open();
  await tick(/Restorative/);
  await tick(/Crowns/);
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(1));
  const [save] = planSaves();
  expect(save?.headers.get("If-Match")).toBe('"plan 1"');
  expect(save?.body).toMatchObject({ PlanNum: 5, PatPlanNum: 9, ForAll: true });
  expect(save?.body).not.toHaveProperty("InsSub");
  const stored = save?.body?.Benefits as Made[];
  expect(stored).toHaveLength(4);
  expect(stored[0]).toMatchObject({ BenefitNum: 1, CovCatNum: 5, Percent: 50, TimePeriod: "CalendarYear" });
  expect(stored.slice(1, 3)).toEqual(benefits.slice(1));
  expect(stored[3]).toMatchObject({ BenefitType: "CoInsurance", CovCatNum: 9, Percent: 50 });
  expect(stored[3]).not.toHaveProperty("BenefitNum");
  expect(visitSaves()).toHaveLength(0);
  await waitFor(async () => expect((await box(/Restorative/)).checked).toBe(false));
});

test("a plan for this subscriber alone can be asked for, and the plan's end goes with it", async () => {
  open();
  await tick(/Plan End/);
  fireEvent.click(await screen.findByRole("radio", { name: "Create new Plan if needed" }));
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(1));
  expect(planSaves()[0]?.body).toMatchObject({ ForAll: false, InsSub: { DateTerm: "2099-12-31" } });
  expect(planSaves()[0]?.body).not.toHaveProperty("Benefits");
});

test("an answer that the plan has ended leads to it, and its page knows from where", async () => {
  const SubscriberDates = [{ Qualifier: "347", DateFrom: "2020-12-31", DateTo: null }];
  const Ack = { EtransNum: 71, Etype: "BenefitResponse271", MessageText: usual, ETag: '"ack"' };
  others["GET /etranss/70/Edit"] = (say) =>
    say(200, { Etrans: etrans, Ack, BenefitAnswer: { SubscriberDates, IsGroupNumMatch: true }, Covers: [912] });
  open();
  const address = (await screen.findByRole("link", { name: "open the plan" })).getAttribute("href");
  expect(address).toMatch(/^\/insurance\/plans\/5\?patplan=\d+&ended=1$/);
  expect(screen.getByRole("link", { name: "Open the plan" }).getAttribute("href")).toBe(
    address?.replace("&ended=1", ""),
  );
});

test("somebody else has changed the plan: nothing is written over, and the next save goes on from theirs", async () => {
  open();
  await tick(/Restorative/);
  others["POST /insplans/Save"] = (say) => {
    plan = { ...plan, Benefits: [{ ...benefits[0], Percent: 70 }, ...benefits.slice(1)] };
    planTag = '"plan 2"';
    delete others["POST /insplans/Save"];
    return say(412, { title: "Changed", status: 412, code: "precondition_failed" });
  };
  await press("Save");
  expect(await screen.findByText(/Somebody else has changed the plan/)).toBeTruthy();
  await waitFor(async () => expect((await line(/Restorative/)).textContent).toMatch(/70%.*50%/));
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(2));
  expect(planSaves()[1]?.headers.get("If-Match")).toBe('"plan 2"');
  expect(planSaves()[1]?.body?.Benefits).toMatchObject([{ BenefitNum: 1, Percent: 50 }, {}, {}]);
});

test("the answer to a save is lost: the plan is read again, and what has gone through isn't sent twice", async () => {
  open();
  await tick(/Crowns/);
  others["POST /insplans/Save"] = (_, body) => {
    plan = { ...plan, Benefits: body?.Benefits };
    planTag = '"plan 2"';
    delete others["POST /insplans/Save"];
    throw new TypeError("Failed to fetch");
  };
  await press("Save");
  expect(await screen.findByText(/It may have been saved/)).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole("checkbox", { name: /Crowns/ })).toBeNull());
  expect((await button("Save")).getAttribute("aria-disabled")).toBe("true");
  await tick(/Restorative/);
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(2));
  expect(planSaves()[1]?.headers.get("If-Match")).toBe('"plan 2"');
  expect(planSaves()[1]?.body?.Benefits).toHaveLength(4);
});

test("the plan is saved and the history isn't: it says so, and only the history goes again", async () => {
  open();
  await tick(/Restorative/);
  await tick(/Last visit, Cleaning/);
  others["POST /procedurelogs/InsuranceHistory/Save"] = (say) => {
    delete others["POST /procedurelogs/InsuranceHistory/Save"];
    return say(422, { title: "Not now", status: 422, code: "validation_failed" });
  };
  await press("Save");
  expect(await screen.findByText(/The plan and the subscriber are saved/)).toBeTruthy();
  expect((await box(/Last visit/)).checked).toBe(true);
  await press("Save");
  await waitFor(() => expect(visitSaves()).toHaveLength(2));
  expect(planSaves()).toHaveLength(1);
  expect(visitSaves()[1]?.body).toMatchObject({
    PatNum: 912,
    InsSubNum: 3,
    EtransNum: 71,
    Items: [{ CodeGroupNum: 4, Quadrant: "", ProcNum: 61, ProcDate: "2026-03-02" }],
  });
  await waitFor(() => expect(screen.queryByText(/The plan and the subscriber are saved/)).toBeNull());
});

test("the history has changed since the first tick: it isn't saved over", async () => {
  open();
  await tick(/Last visit, Cleaning/);
  history = [{ ...history[0], Dates: [{ ProcNum: 61, ProcDate: "2025-06-01", ProcStatus: "EO" }] }];
  await press("Save");
  expect(await screen.findByText(/Somebody else has changed the insurance history/)).toBeTruthy();
  expect(visitSaves()).toHaveLength(0);
  await press("Save");
  await waitFor(() => expect(visitSaves()).toHaveLength(1));
});

test("whose percentage it is can be turned around, and that takes the ticks of the benefits away", async () => {
  message = answerText("EB*A*IND*25*****0.3~");
  open();
  expect((await line(/Restorative/)).textContent).toMatch(/80%.*70%/);
  await tick(/Restorative/);
  fireEvent.click(screen.getByRole("radio", { name: "the insurance's" }));
  await waitFor(async () => expect((await line(/Restorative/)).textContent).toMatch(/80%.*30%/));
  expect((await box(/Restorative/)).checked).toBe(false);
});

test("of two lines for the same thing only one can be ticked, and Select all leaves them alone", async () => {
  message = answerText("EB*A*IND*25*****0.3~EB*A*IND*25***23**0.4~EB*A*IND*36*****0.5~");
  open();
  await press("Select all");
  expect((await box(/Crowns/)).checked).toBe(true);
  const [one, two] = (await screen.findAllByRole("checkbox", { name: /Restorative/ })) as HTMLInputElement[];
  expect([one?.checked, two?.checked]).toEqual([false, false]);
  fireEvent.click(one as HTMLElement);
  fireEvent.click(two as HTMLElement);
  expect([one?.checked, two?.checked]).toEqual([false, true]);
});

test("Excluded beside the plan's percentage: both stand on both sides, with what an estimate goes by", async () => {
  message = answerText("EB*I*IND*25~EB*I*IND*36~");
  open();
  const excluded = await line(/Restorative/);
  expect(excluded.textContent).toMatch(/80% per calendar year.*Excluded; 80% per calendar year/);
  expect(excluded.textContent).toContain(
    "Both stand in the plan then, a percentage and Excluded. Estimates take Excluded, whatever the percentage: nothing from the insurance for this work.",
  );
  expect(excluded.textContent).toContain("Nothing is removed here.");
  // Without a percentage there is nothing to say, and Select all takes only that one.
  const alone = (await line(/Crowns/)).textContent;
  expect(alone).toContain("Excluded");
  expect(alone).not.toMatch(/Both stand|Estimates take/);
  await press("Select all");
  expect((await box(/Crowns/)).checked).toBe(true);
  expect((await box(/Restorative/)).checked).toBe(false);
  await tick(/Restorative/);
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(1));
  expect(planSaves()[0]?.body?.Benefits).toMatchObject([
    { BenefitNum: 1, Percent: 80 },
    {},
    {},
    { BenefitType: "Exclusions", CovCatNum: 5 },
    { BenefitType: "Exclusions", CovCatNum: 9 },
  ]);
});

test("a percentage for work that the plan excludes, or that the same answer excludes, says so too", async () => {
  plan = { ...plan, Benefits: [...benefits, { BenefitNum: 4, BenefitType: "Exclusions", CovCatNum: 5 }] };
  message = answerText("EB*A*IND*25*****0.5~EB*A*IND*36*****0.5~EB*I*IND*36~");
  open();
  expect((await line(/Restorative/)).textContent).toMatch(
    /80% per calendar year; Excluded.*50% per calendar year; Excluded/,
  );
  expect((await line(/Restorative/)).textContent).toContain("Both stand in the plan then");
  for (const one of [/Co-Insurance.*Crowns/, /Non-Covered.*Crowns/])
    expect((await line(one)).textContent).toContain(
      "If you save both, both stand in the plan. Estimates take Excluded",
    );
});

test("a category that is excluded names the percentages inside it, and the other way round", async () => {
  // Restorative has the code of the plan's own percentage; Crowns has nothing that the practice uses.
  spans = [{ CovCatNum: 5, FromCode: "EX000", ToCode: "EX099" }];
  const exam = { BenefitNum: 4, BenefitType: "CoInsurance", CodeNum: 31, Percent: 100 };
  plan = { ...plan, Benefits: [{ BenefitNum: 6, BenefitType: "Exclusions", CovCatNum: 9 }, exam] };
  message = answerText("EB*I*IND*25~EB*I*IND*26~");
  open();
  await waitFor(async () =>
    expect((await line(/Restorative/)).textContent).toContain(
      "There are percentages for a part of this work, in the plan: EX001-Exam 100%. Excluded wins there too",
    ),
  );
  expect((await line(/Endodontics/)).textContent).not.toContain("Excluded wins");
  await press("Select all");
  expect((await box(/Restorative/)).checked).toBe(false);
  expect((await box(/Endodontics/)).checked).toBe(true);
});

test("what the plan has already, both of it, is said too", async () => {
  plan = {
    ...plan,
    Benefits: [...benefits, { BenefitNum: 4, BenefitType: "Exclusions", CoverageLevel: "Individual", CovCatNum: 5 }],
  };
  message = answerText("EB*I*IND*25~");
  open();
  const said = await screen.findByText(/^Both stand in the plan, a percentage and Excluded\. Estimates take Excluded/);
  expect(said.closest("tr, li")?.textContent).toContain("As in the plan");
});

test("an answer about somebody else of the family gives this page the family's lines only", async () => {
  etrans = { ...etrans, PatNum: 913 };
  items = [{ ...request, PatNum: 913, PatientName: names(913, "Ben") }];
  message = answerText("HL*4*3*23*0~NM1*03*1*SAMPLE*BEN~EB*C*IND*30***23*25~EB*C*FAM*30***23*150~");
  open();
  expect(await box(/Deductible, Family/)).toBeTruthy();
  expect(screen.queryByRole("checkbox", { name: /Deductible, Individual/ })).toBeNull();
  expect(screen.getByText("It is for Ben Sample alone.")).toBeTruthy();
  const theirs = screen.getByRole("link", { name: "Eligibility of Ben Sample" });
  expect(theirs.getAttribute("href")).toBe("/patients/913/eligibility");
  expect(sent("GET /procedurelogs/InsuranceHistory/Edit")).toHaveLength(0);
});

test("the payer refuses, or has not answered yet", async () => {
  message = answerText("AAA*N**75*C~");
  open();
  expect(await screen.findByText(/Subscriber\/Insured Not Found. Please Correct and Resubmit/)).toBeTruthy();
  cleanup();
  message = "";
  open();
  expect(await screen.findByText(/has not answered yet/)).toBeTruthy();
});

test("the request names only the record, and what the server says against it stays on the page", async () => {
  items = [];
  others["POST /etranss/Eligibility"] = (say) =>
    say(422, { title: "Please fix the following errors first:", detail: "Birthdate", status: 422, code: "invalid" });
  open();
  expect(await screen.findByText("No payer was asked yet about this insurance.")).toBeTruthy();
  await press("Request benefits");
  expect(await screen.findByText(/Please fix the following errors first/)).toBeTruthy();
  others["POST /etranss/Eligibility"] = (say) => {
    items = [request];
    return say(200, { EtransNum: 70, AckEtransNum: 71, Pending: false });
  };
  await press("Request benefits");
  expect(await line(/Restorative/)).toBeTruthy();
  expect(sent("POST /etranss/Eligibility")).toHaveLength(2);
  expect(sent("POST /etranss/Eligibility")[0]?.body).toEqual({ PatNum: 912, PlanNum: 5, InsSubNum: 3 });
});

test("without a clearinghouse nobody can be asked, and the page says what has to be set up", async () => {
  clearinghouse = "0";
  open();
  expect((await button("Request benefits")).getAttribute("aria-disabled")).toBe("true");
  const way = screen.getByRole("link", { name: "Clearinghouses" });
  expect(way.getAttribute("href")).toBe("/setup/insurance/clearinghouses");
});

test("a request is deleted in the version that the question was about", async () => {
  others["POST /etranss/70/DeleteEligibility"] = (say) => say(412, { title: "Changed", status: 412, code: "x" });
  open();
  await press("Delete");
  const dialog = await screen.findByRole("dialog");
  etrans = { ...etrans, ETag: '"request 2"', Note: "Called them" };
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText(/Nothing was deleted/)).toBeTruthy();
  const gone = () => sent("POST /etranss/70/DeleteEligibility");
  expect(gone()[0]?.headers.get("If-Match")).toBe('"request 1"');
  others["POST /etranss/70/DeleteEligibility"] = (say) => {
    items = [];
    return say(204);
  };
  await press("Delete");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(await screen.findByText("No payer was asked yet about this insurance.")).toBeTruthy();
  expect(gone()[1]?.headers.get("If-Match")).toBe('"request 2"');
});

test("the note is saved in the version in which one began to type", async () => {
  others["POST /etranss/70/Note"] = (say, body) => {
    etrans = { ...etrans, ...body, ETag: '"request 2"' };
    return say(200, etrans);
  };
  open();
  fireEvent.change(await screen.findByLabelText("Note"), { target: { value: "Called them" } });
  await press("Save note");
  await waitFor(() => expect(sent("POST /etranss/70/Note")).toHaveLength(1));
  const [save] = sent("POST /etranss/70/Note");
  expect(save?.body).toEqual({ Note: "Called them" });
  expect(save?.headers.get("If-Match")).toBe('"request 1"');
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save note" })).toBeNull());
});

test("who may not change plans can read everything and take nothing over", async () => {
  granted = ["FamilyModule"];
  open();
  expect((await box(/Restorative/)).disabled).toBe(true);
  for (const name of ["Save", "Select all", "Delete"])
    expect((await button(name)).getAttribute("aria-disabled")).toBe("true");
});

/** What can be done with a line of the answer, beside its tick. */
const act = async (what: string, of: RegExp) => {
  await waitFor(() => {
    const all = screen.getAllByRole("button", { name: new RegExp(`^${what} `) });
    const one = all.find((each) => of.test(each.textContent ?? "")) as HTMLElement;
    expect(one.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(one);
  });
};

test("a benefit is put right by hand before it is taken over, and can be again as the payer says", async () => {
  open();
  await act("Change the benefit", /Restorative/);
  const percent = await screen.findByLabelText("Percent");
  expect((percent as HTMLInputElement).value).toBe("50");
  fireEvent.change(percent, { target: { value: "60" } });
  await press("OK");
  await waitFor(async () => expect((await line(/Restorative/)).textContent).toMatch(/60%/));
  await act("As the payer says", /Restorative/);
  await waitFor(async () => expect((await line(/Restorative/)).textContent).not.toMatch(/60%/));
  await act("Change the benefit", /Restorative/);
  fireEvent.change(await screen.findByLabelText("Percent"), { target: { value: "60" } });
  await press("OK");
  await waitFor(async () => expect((await line(/Restorative/)).textContent).toMatch(/60%/));
  await tick(/Restorative/);
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(1));
  const [stored] = (planSaves()[0]?.body?.Benefits ?? []) as Made[];
  expect(stored).toMatchObject({ BenefitNum: 1, CovCatNum: 5, Percent: 60 });
});

test("a benefit is made of a line that could not be read", async () => {
  open();
  await screen.findByRole("table", { name: "Not read" });
  await act("Make a benefit", /ZZ|Not read/);
  fireEvent.change(await screen.findByLabelText("Percent"), { target: { value: "40" } });
  await press("OK");
  await waitFor(() => expect(screen.queryByRole("table", { name: "Not read" })).toBeNull());
  await tick(/Not read/);
  await press("Save");
  await waitFor(() => expect(planSaves()).toHaveLength(1));
  const stored = (planSaves()[0]?.body?.Benefits ?? []) as Made[];
  expect(stored.at(-1)).toMatchObject({ BenefitType: "CoInsurance", Percent: 40 });
});

test("the answer is printed with what each line would be in the plan, and the audit trail has it first", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  open();
  await press("Print");
  await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  expect(sent("POST /audit/trail/Printing")[0]?.body).toEqual({
    Kind: "BenefitRequest",
    EtransNum: 70,
    Action: "Previewed",
  });
  const paper = document.querySelector("[data-paper]")?.textContent;
  expect(paper).toContain("Subscriber: Anna Sample");
  expect(paper).toMatch(/Restorative.*50%/);
});

test("the payer's group number stands beside the plan's, and a page that a line names can be opened", async () => {
  message = answerText("REF*6P*2002~EB*1*IND*30~MSG*https%3A%2F%2Fexample.com%2Fplan~");
  open();
  expect(await screen.findByText("2002")).toBeTruthy();
  await press("Raw text");
  const link = screen.getByRole("link", { name: "https://example.com/plan" });
  expect(link.getAttribute("rel")).toBe("noreferrer");
});

test("a Canadian request is opened on its own page, and the answer shown is the newest of the others", async () => {
  items = [{ ...request, EtransNum: 75, Etype: "Eligibility_CA", DateTimeTrans: "2027-03-09T09:00:00" }, ...items];
  open();
  await line(/Restorative/);
  const links = screen.getAllByRole("link").map((one) => one.getAttribute("href"));
  expect(links).toContain("/insurance/messages/75");
  expect(sent("GET /etranss/75/Edit")).toHaveLength(0);
});
