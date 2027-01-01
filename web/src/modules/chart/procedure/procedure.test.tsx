// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Procedure, through the page, against a made-up server.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, PatNum, procedure, today } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import { withTypeCode } from "./CanadaPart";
import { closingOf, whyNotAnyway } from "./closing";
import { bodyOf, changesOf, dayToComplete } from "./editing";
import { amountsOf, noBillOf } from "./estimates";

giveSizes();

const everyRight = [
  "AdjustmentCreate",
  "AdjustmentEdit",
  "ClaimSentEdit",
  "InsWriteOffEdit",
  "ProcComplCreate",
  "ProcCompleteAddAdj",
  "ProcCompleteEdit",
  "ProcCompleteEditMisc",
  "ProcCompleteNote",
  "ProcCompleteStatusEdit",
  "ProcDelete",
  "ProcEditShowFee",
  "ProcExistingEdit",
  "ProcTPEditFee",
];
const grants = (...but: string[]) =>
  everyRight
    .filter((one) => !but.includes(one))
    .map((PermType) => ({ PermType }) as Partial<Schemas["AuthPermission"]>);

const estimate = (more: Partial<Schemas["ClaimProc"]> = {}): Schemas["ClaimProc"] => ({
  ClaimProcNum: 71,
  ProcNum: 12,
  ClaimNum: null,
  PlanNum: 51,
  InsSubNum: 61,
  Status: "Estimate",
  NoBillIns: false,
  Percentage: 80,
  PercentOverride: -1,
  CopayAmt: -1,
  CopayOverride: -1,
  DedEst: 50,
  DedEstOverride: -1,
  InsEstTotal: 440,
  InsEstTotalOverride: -1,
  WriteOffEst: -1,
  WriteOffEstOverride: -1,
  ...more,
});
const windowOf = (own: Partial<Schemas["Procedure"]> & { ETag?: string } = {}, more: object = {}) => ({
  ProcNum: 12,
  PatNum,
  Procedure: {
    ProcNum: 12,
    PatNum,
    CodeNum: codes.crown,
    ProcStatus: "TP",
    ProcDate: "2026-05-04",
    DateTP: "2026-05-04",
    DateEntryC: "2026-05-04",
    ToothNum: "14",
    Surf: "",
    ProcFee: 600,
    ProvNum: 1,
    Priority: 401,
    IsLocked: false,
    ETag: '"p12"',
    ...own,
  },
  Note: null,
  AptDateTime: null,
  IsAptGone: false,
  MultiVisit: null,
  InvalidPatPlans: [],
  SubstitutionLinks: [],
  LabProcedures: [],
  PrimaryTeeth: [],
  BodySite: null,
  Materials: { Count: 0, ImplantLots: [] },
  Covers: { PatNums: [PatNum] },
  PatPlans: [{ InsSubNum: 61, Ordinal: 1 }],
  InsSubs: [{ InsSubNum: 61, PlanNum: 51 }],
  InsPlans: [{ PlanNum: 51, GroupName: "Sample PPO", CarrierNum: 41, IsMedical: false }],
  Benefits: [],
  ClaimProcs: [estimate()],
  Claims: [],
  PaySplits: [],
  Payments: [],
  Adjustments: [],
  RefAttaches: [],
  OrthoProcLink: null,
  ...more,
});

const readIt = "GET /procedurelogs/12/EditData";
const saveIt = "POST /procedurelogs/12/Save";
const preview = "POST /claimprocs/Preview";
const planned = procedure(codes.crown, "TP", { ToothNum: "14", ETag: '"p12"' }, { ObjectNum: 12 });

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.permissions = grants();
  server.lists = { prefs: { AllowSettingProcsComplete: "1", DefaultProcedurePlaceService: "8" } };
  server.chart = makeChart({ ProgressNotes: [planned] });
  server.answer(readIt, { body: windowOf() });
  server.answer("GET /procedurelogs/Amounts", { body: { PatNum, Items: [{ ProcNum: 12, PatPortion: 160 }] } });
  server.answer(saveIt, { body: { ProcNum: 12, CodeNum: codes.crown } });
  server.answer(preview, {
    body: { Items: [{ ProcIndex: 0, ProcNum: 12, ScheduledFee: 777, ClaimProcs: [estimate({ InsEstTotal: 512 })] }] },
  });
});
afterEach(closeChart);

const panel = () => screen.getByRole("complementary", { name: "Edit Procedure" });
const field = (name: string) => within(panel()).getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => {
  fireEvent.change(field(name), { target: { value } });
  fireEvent.blur(field(name));
};
const press = (name: string, place: HTMLElement = panel()) =>
  fireEvent.click(within(place).getByRole("button", { name }));
const open = async () => {
  await openChart(server);
  const list = screen.getByRole("treegrid", { name: "Progress Notes" });
  fireEvent.doubleClick(within(list).getByText("Treatment 2"));
  await waitFor(() => expect(field("Amount")).toBeTruthy(), { timeout: 5000 });
};
const saves = () => server.saves.filter(({ path }) => path.endsWith("/Save"));
const asks = (code: string) =>
  server.refuse("question", {
    question: {
      code,
      text: `About ${code}`,
      choices: [
        { value: "Yes", label: "Yes" },
        { value: "No", label: "No" },
      ],
    },
  });

describe("what is changed beside the procedure, or seldom", () => {
  const withLists = (prefs: Record<string, string>, more: object = {}) => {
    server.lists = { prefs: { AllowSettingProcsComplete: "1", ...prefs }, ...more } as never;
  };
  const choose = (label: string, text: string) => {
    fireEvent.click(field(label));
    fireEvent.click(screen.getByRole("option", { name: text }));
  };

  test("referral and materials have panels of their own; materials only where the stock is counted", async () => {
    await open();
    expect(within(panel()).queryByRole("button", { name: "Materials" })).toBeNull();
    press("Referral");
    await screen.findByRole("complementary", { name: /Referral/ });
  });

  test("for medical insurance: who ordered it, a code from the table, the body site", async () => {
    withLists(
      { ShowFeatureMedicalInsurance: "1", ShowFeatureEhr: "1" },
      {
        Referrals: [
          { ReferralNum: 5, LName: "Sample", FName: "Dora", IsDoctor: true, IsHidden: false },
          { ReferralNum: 6, LName: "Nobody", FName: "", IsDoctor: false, IsHidden: false },
        ],
      },
    );
    server.answer("GET /icd10s", { body: { Items: [{ Icd10Code: "K02.9", Description: "Made-up caries" }] } });
    server.answer("GET /snomeds", { body: { Items: [{ SnomedCode: "123", Description: "Made-up tooth" }] } });
    await open();
    press("Find a diagnosis code");
    type("Search ICD-10 by code or words", "caries");
    fireEvent.click(await within(panel()).findByRole("button", { name: "K02.9 Made-up caries" }));
    expect(field("ICD-10 Diagnosis Code 1").value).toBe("K02.9");
    press("Find the body site");
    type("Search SNOMED by code or words", "tooth");
    fireEvent.click(await within(panel()).findByRole("button", { name: "123 Made-up tooth" }));
    expect(field("SNOMED CT Body Site").value).toBe("Made-up tooth");
    choose("Ordering Provider Override", "Sample, Dora (referral)");
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toMatchObject({
      Procedure: { DiagnosticCode: "K02.9", SnomedBodySite: "123", OrderingReferralNum: 5 },
    });
  });

  test("in Canada the kind of work and the two lab fees", async () => {
    withLists({ LanguageAndRegion: "en-CA" });
    server.answer(readIt, {
      body: windowOf({}, { LabProcedures: [{ ProcNum: 21, CodeNum: 9, ProcFee: 40, ProcStatus: "TP" }] }),
    });
    await open();
    expect(field("Lab Fee 1").value).toBe("40.00");
    type("Lab Fee 2", "12.5");
    fireEvent.click(field("Appliance lost"));
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toMatchObject({ LabFees: [40, 12.5], Procedure: { CanadianTypeCodes: "L" } });
  });

  test("none of the kinds stands alone", () => {
    expect(withTypeCode("X", "C", true)).toBe("C");
    expect(withTypeCode("CL", "A", true)).toBe("ACL");
    expect(withTypeCode("C", "C", false)).toBe("X");
    expect(withTypeCode("ACL", "X", true)).toBe("X");
  });
});

describe("Edit Procedure", () => {
  test("a double click opens it, and only what was changed is saved, with the version that was read", async () => {
    await open();
    expect(field("Tooth").value).toBe("14");
    expect(panel().textContent).toContain("Sample PPO");
    expect(await screen.findByText("160.00")).toBeTruthy();
    await expectNoAxeFaults();
    type("Tooth", "15");
    type("Billing Note", "Made-up words");
    press("Save");
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    expect(saves()).toHaveLength(1);
    expect(saves()[0]?.headers.get("If-Match")).toBe('"p12"');
    expect(saves()[0]?.body).toEqual({
      Procedure: { ToothNum: "15", BillingNote: "Made-up words" },
      ClaimNumsSeen: [],
      Answers: {},
    });
  });

  test("nothing changed sends nothing", async () => {
    await open();
    press("Save");
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    expect(server.saves).toEqual([]);
  });

  test("a typed fee shows what the insurance would pay, before it is saved", async () => {
    await open();
    type("Amount", "700");
    await waitFor(() => expect(panel().textContent).toContain("512.00"), { timeout: 2000 });
    expect(panel().textContent).toContain("not saved yet");
    expect(server.asked.find(({ path }) => path === "/claimprocs/Preview")?.body).toMatchObject({
      Procedures: [{ ProcNum: 12, Procedure: { ProcFee: 700 } }],
    });
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toMatchObject({ Procedure: { ProcFee: 700 }, IsFeeTyped: true });
  });

  test("another code brings the practice's fee, and nobody has typed it", async () => {
    await open();
    fireEvent.click(field("Procedure Code"));
    fireEvent.click(await screen.findByRole("option", { name: /EX013/ }));
    await waitFor(() => expect(field("Amount").value).toBe("777.00"));
    // Only codes for the same part of the mouth can be chosen.
    fireEvent.click(field("Procedure Code"));
    expect(screen.queryByRole("option", { name: /EX007/ })).toBeNull();
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toEqual({
      Procedure: { CodeNum: codes.own, ProcFee: 777 },
      ClaimNumsSeen: [],
      Answers: {},
    });
  });

  test("Do Not Bill to Ins shows at once what it does, and goes with the save", async () => {
    await open();
    fireEvent.click(field("Do Not Bill to Ins"));
    await waitFor(() => expect(server.asked.some(({ path }) => path === "/claimprocs/Preview")).toBe(true));
    expect(server.asked.find(({ path }) => path === "/claimprocs/Preview")?.body).toMatchObject({
      Procedures: [{ Procedure: { NoBillIns: true } }],
      ClaimProcs: [{ ClaimProcNum: 71, NoBillIns: true }],
    });
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toMatchObject({ NoBillIns: true });
    expect(saves()[0]?.body).not.toHaveProperty("Procedure");
  });

  test("a locked one can only be made invalid", async () => {
    server.answer(readIt, { body: windowOf({ ProcStatus: "C", IsLocked: true }) });
    await open();
    expect(within(panel()).queryByRole("button", { name: "Save" })).toBeNull();
    press("More for this procedure");
    fireEvent.click(screen.getByRole("menuitem", { name: "Invalidate" }));
    press("Invalidate", await screen.findByRole("dialog"));
    await waitFor(() => expect(server.saves.at(-1)?.path).toBe("/procedurelogs/12/Invalidate"));
  });

  test("what can't be read is said and not saved", async () => {
    await open();
    type("Tooth", "99");
    press("Save");
    expect(await screen.findByText(/Nothing was saved\. This code needs a tooth\./)).toBeTruthy();
    expect(server.saves).toEqual([]);
  });

  test("the recommended code: with No it is saved as it is, unless the practice wants it", async () => {
    server.answer(saveIt, asks("auto_code"), { body: { ProcNum: 12, CodeNum: codes.crown } });
    await open();
    type("Tooth", "8");
    press("Save");
    press("No", await screen.findByRole("dialog"));
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves()[1]?.body).toMatchObject({ Answers: { auto_code: "No" } });
  });

  test("Set Complete takes today and the practice's place, and keeps what was changed", async () => {
    await open();
    type("Amount", "650");
    press("Set Complete");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toMatchObject({
      Procedure: { ProcStatus: "C", PlaceService: "School", ProcFee: 650 },
    });
  });

  test("Set Complete takes the patient's site over, where the server says it", async () => {
    server.answer(readIt, { body: windowOf({ SiteNum: 3 }, { PatientSiteNum: 5 }) });
    await open();
    press("Set Complete");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toMatchObject({ Procedure: { ProcStatus: "C", SiteNum: 5 } });
  });

  test("from a server that doesn't say it, no site is sent", async () => {
    server.answer(readIt, { body: windowOf({ SiteNum: 3 }) });
    await open();
    press("Set Complete");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.body).toHaveProperty("Procedure.ProcStatus", "C");
    expect(saves()[0]?.body).not.toHaveProperty("Procedure.SiteNum");
  });

  test("on a claim the fields are closed until somebody wants it all the same; tooth and code stay closed", async () => {
    const ClaimProcs = [estimate({ ClaimNum: 9, Status: "NotReceived" })];
    const Claims = [{ ClaimNum: 9, ClaimStatus: "S", ClaimType: "P", DateSent: "2026-05-05" }];
    server.answer(readIt, { body: windowOf({ ProcStatus: "C" }, { ClaimProcs, Claims }) });
    await open();
    expect(field("Amount").readOnly).toBe(true);
    press("Edit Anyway");
    expect(field("Amount").readOnly).toBe(false);
    expect(field("Tooth").readOnly).toBe(true);
  });

  test("without the permission there is no amount", async () => {
    server.permissions = grants("ProcEditShowFee");
    await openChart(server);
    fireEvent.doubleClick(within(screen.getByRole("treegrid", { name: "Progress Notes" })).getByText("Treatment 2"));
    await waitFor(() => expect(field("Tooth")).toBeTruthy());
    expect(within(panel()).queryByLabelText("Amount")).toBeNull();
  });

  test.each([
    ["lost", "lost" as const],
    ["still running", "idempotency_in_progress"],
  ])(
    "%s: what was typed stays, nobody hears that nothing was saved, and Save sends the same once more",
    async (_, what) => {
      const first = what === "lost" ? "lost" : server.refuse(what);
      server.answer(saveIt, first, { body: { ProcNum: 12, CodeNum: codes.crown } });
      await open();
      type("Tooth", "15");
      press("Save");
      expect(await screen.findByText(/It may have been saved|It is still being saved/)).toBeTruthy();
      expect(screen.queryByText(/nothing was saved/i)).toBeNull();
      expect(field("Tooth").value).toBe("15");
      press("Save");
      await waitFor(() => expect(server.saves).toHaveLength(2));
      const keys = server.saves.map(({ headers }) => headers.get("Idempotency-Key"));
      expect(keys[1]).toBe(keys[0]);
    },
  );

  test("an estimate for another plan: made at once from what is typed, and only that one can be taken back", async () => {
    const plan = (InsSubNum: number, CarrierName: string, IsOfPatient: boolean) => ({
      InsSubNum,
      PlanNum: InsSubNum - 10,
      SubscriberName: { FName: "Sam", LName: "Sample" },
      CarrierName,
      DateEffective: "2026-01-01",
      DateTerm: null,
      IsOfPatient,
      PatPlanCount: 1,
      IsPlanGone: false,
    });
    server.answer(`GET /patients/${PatNum}/InsPlansToChoose`, {
      body: { PatNum, PatPlans: [], InsSubs: [plan(61, "Sample Life", true), plan(62, "Made-up Dental", false)] },
    });
    server.answer("POST /claimprocs/Estimate", { body: { Created: true, ClaimProc: { ClaimProcNum: 72 } } });
    await open();
    type("Amount", "700");
    press("Add Estimate");
    const choosing = await screen.findByRole("group", { name: "Estimate for which plan" });
    await within(choosing).findByText("Sample Life");
    expect(within(choosing).queryByText("Made-up Dental")).toBeNull();
    fireEvent.click(within(choosing).getByLabelText(/Show plans of the family/));
    await expectNoAxeFaults();
    server.answer(readIt, {
      body: windowOf({}, { ClaimProcs: [estimate(), estimate({ ClaimProcNum: 72, PlanNum: 52 })] }),
    });
    press("Add an estimate of Made-up Dental", choosing);
    await screen.findByText("Estimate added.");
    expect(server.saves.find(({ path }) => path === "/claimprocs/Estimate")?.body).toEqual({
      ProcNum: 12,
      PlanNum: 52,
      InsSubNum: 62,
      History: true,
      Procedure: { ProcFee: 700 },
    });
    // What was typed is still to be saved.
    expect(field("Amount").value).toBe("700.00");
    const now = estimate({ ClaimProcNum: 72, PlanNum: 52 });
    // Somebody else has entered something in it: nothing is deleted.
    server.answer(
      "GET /claimprocs/72",
      { body: { ...now, InsPayEst: 7 }, etag: '"c71"' },
      { body: now, etag: '"c72"' },
    );
    server.answer("DELETE /claimprocs/72", { status: 204 });
    fireEvent.click(await within(panel()).findByRole("button", { name: "Take the new estimate back" }));
    await screen.findByText(/Someone else has changed this just now/);
    expect(server.saves.some(({ method }) => method === "DELETE")).toBe(false);
    fireEvent.click(within(panel()).getByRole("button", { name: "Take the new estimate back" }));
    fireEvent.click(await screen.findByRole("button", { name: "Take it back" }));
    await screen.findByText("The estimate is gone again.");
    expect(server.saves.find(({ method }) => method === "DELETE")?.query.get("Context")).toBe("AddEstimateCancel");
  });

  test("an adjustment without a procedure is linked, after the questions, and not when it was changed meanwhile", async () => {
    const mine = {
      AdjNum: 81,
      AdjDate: "2026-05-02",
      AdjAmt: -50,
      AdjType: 0,
      ProvNum: 2,
      ClinicNum: null,
      ProcNum: null,
    };
    server.answer(readIt, { body: windowOf({ ProcStatus: "C" }) });
    server.answer("GET /adjustments", { body: { Items: [mine, { ...mine, AdjNum: 82, ProcNum: 5 }] } });
    server.answer("GET /adjustments/81", { body: { ...mine, ProcNum: 9 }, etag: '"a1"' }, { body: mine, etag: '"a2"' });
    server.answer("PUT /adjustments/81", asks("overpaid_procedure"), { body: { ...mine, ProcNum: 12 } });
    await open();
    press("Link Existing");
    const choosing = await screen.findByRole("group", { name: "Adjustments without a procedure" });
    const link = await within(choosing).findByRole("button", { name: /^Link/ });
    expect(server.asked.find(({ path }) => path === "/adjustments")?.query.get("Unattached")).toBe("true");
    fireEvent.click(link);
    press("Yes", await screen.findByRole("dialog"));
    await screen.findByText(/Somebody else has changed this adjustment meanwhile/);
    expect(server.saves).toEqual([]);
    fireEvent.click(within(choosing).getByRole("button", { name: /^Link/ }));
    press("Yes", await screen.findByRole("dialog"));
    await waitFor(() => expect(server.saves).toHaveLength(1));
    press("Yes", await screen.findByRole("dialog"));
    await screen.findByText("The adjustment is on this procedure now.");
    expect(server.saves.map(({ body }) => body)).toEqual([
      { ProcNum: 12, Answers: {} },
      { ProcNum: 12, Answers: { overpaid_procedure: "Yes" } },
    ]);
    expect(server.saves[0]?.headers.get("If-Match")).toBe('"a2"');
  });

  test("a new adjustment opens for this procedure, and for the provider that stands here", async () => {
    server.answer(readIt, { body: windowOf({ ProcStatus: "C" }) });
    await open();
    press("Add New Adj");
    await waitFor(() => expect(server.asked.some(({ path }) => path === "/adjustments/NewEdit")).toBe(true), {
      timeout: 5000,
    });
    const { query } = server.asked.find(({ path }) => path === "/adjustments/NewEdit") as { query: URLSearchParams };
    expect([query.get("PatNum"), query.get("ProcNum")]).toEqual([String(PatNum), "12"]);
  });

  test("without the permission for it, the button says why", async () => {
    server.permissions = grants("ProcCompleteAddAdj");
    server.answer(readIt, { body: windowOf({ ProcStatus: "C" }) });
    await open();
    for (const name of [/^Add New Adj/, /^Link Existing/])
      expect(within(panel()).getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true");
  });

  test("without the right for write-offs there is no estimate to add, and the button says why", async () => {
    server.permissions = grants("InsWriteOffEdit");
    await open();
    expect(
      within(panel())
        .getByRole("button", { name: /^Add Estimate/ })
        .getAttribute("aria-disabled"),
    ).toBe("true");
  });

  test("a colleague saves while one types: the save goes by the version one began with, and nothing is written over", async () => {
    await open();
    type("Amount", "700");
    // The page hears of it, and reads the procedure again.
    server.answer(readIt, { body: windowOf({ ETag: '"p13"', BillingNote: "Theirs", ProcFee: 650 }) });
    server.tells("procedure.updated");
    await screen.findByText(/Somebody else has changed this procedure meanwhile/);
    expect(field("Billing Note").value).toBe("Theirs");
    expect(panel().textContent).toContain("You both changed Amount");
    server.answer(saveIt, server.refuse("changed", {}, 412), { body: { ProcNum: 12, CodeNum: codes.crown } });
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(1));
    expect(saves()[0]?.headers.get("If-Match")).toBe('"p12"');
    expect(saves()[0]?.body).toMatchObject({ Procedure: { ProcFee: 700 } });
    await waitFor(() =>
      expect(within(panel()).getByRole("button", { name: "Save" }).getAttribute("aria-busy")).not.toBe("true"),
    );
    // Seen now. Only one's own goes, by the version that stands there.
    expect(field("Amount").value).toBe("700.00");
    press("Save");
    await waitFor(() => expect(saves()).toHaveLength(2));
    expect(saves()[1]?.headers.get("If-Match")).toBe('"p13"');
    expect(saves()[1]?.body).toMatchObject({ Procedure: { ProcFee: 700 } });
    expect(saves()[1]?.body).not.toHaveProperty("Procedure.BillingNote");
  });

  test("what one takes back isn't held against a colleague's newer value", async () => {
    await open();
    type("Amount", "700");
    server.answer(readIt, { body: windowOf({ ETag: '"p13"', ProcFee: 650 }) });
    server.tells("procedure.updated");
    await screen.findByText(/Somebody else has changed this procedure meanwhile/);
    type("Amount", "600");
    await waitFor(() => expect(field("Amount").value).toBe("650.00"));
    press("Save");
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    expect(saves()).toEqual([]);
  });

  test("a refused save leaves everything that was typed", async () => {
    server.answer(saveIt, server.refuse("treatment_area", { title: "Not allowed due to treatment area mismatch." }));
    await open();
    type("Tooth", "15");
    press("Save");
    expect(await screen.findByText(/treatment area mismatch/)).toBeTruthy();
    expect(field("Tooth").value).toBe("15");
  });
});

describe("one that isn't entered yet", () => {
  test("is changed from the questions, and entered with the rest", async () => {
    const Entries = [{ CodeNum: codes.crown, ToothNum: "8", Surf: "", ProcStatus: "TP", Pick: 0 }];
    server.answer(
      "POST /procedurelogs/Batch",
      server.refuse("question", {
        Entry: 0,
        Entries,
        CodeNum: codes.own,
        question: { code: "auto_code", text: "Another code fits better.", choices: [] },
      }),
      { body: { Items: [{ ProcNum: 99, CodeNum: codes.crown }], Warnings: [] } },
    );
    await openChart(server);
    fireEvent.change(screen.getByLabelText("Teeth and treatment"), { target: { value: "8 ex002" } });
    fireEvent.click(screen.getByRole("button", { name: "Enter" }));
    press("Edit Procedure", await screen.findByRole("complementary", { name: /question/ }));
    type("Tooth", "9");
    type("Amount", "321");
    press("Done");
    const questions = await screen.findByRole("complementary", { name: "Before entering" });
    press("Enter 1 Procedure", questions);
    await waitFor(() => expect(server.saves.filter(({ path }) => path.endsWith("/Batch"))).toHaveLength(2));
    const body = server.saves.filter(({ path }) => path.endsWith("/Batch"))[1]?.body;
    expect(body).toMatchObject({ Entries: [{ CodeNum: codes.crown, ToothNum: "9", ProcFee: 321 }] });
  });
});

describe("the rules", () => {
  test("only what is another than before is sent", () => {
    expect(changesOf({ Priority: null, Surf: "MO" }, { Priority: 0, Surf: "MOD" })).toEqual({ Surf: "MOD" });
    expect(bodyOf({ changes: {}, isFeeTyped: false, noBill: null }, [])).toBeNull();
    expect(bodyOf({ changes: {}, isFeeTyped: true, noBill: true }, [{ ClaimNum: 4 }, { ClaimNum: 4 }])).toEqual({
      NoBillIns: true,
      ClaimNumsSeen: [4],
    });
  });

  test("the day of its appointment, and never one that is still to come", () => {
    expect(dayToComplete({ AptNum: 0 }, today)).toEqual({ day: today, isAptGone: false });
    expect(dayToComplete({ AptNum: 3, AptDateTime: "2026-12-01T09:00:00" }, today)).toMatchObject({
      day: "2026-12-01",
    });
    expect(dayToComplete({ AptNum: 3, AptDateTime: "2027-02-01T09:00:00" }, today)).toHaveProperty("why");
    expect(dayToComplete({ AptNum: 3, IsAptGone: true }, today)).toEqual({ day: today, isAptGone: true });
  });

  test("the amounts of an estimate, with what somebody typed over them", () => {
    expect(amountsOf(estimate({ PercentOverride: 50, InsEstTotalOverride: 0 }))).toEqual([
      ["Deduct", "50.00"],
      ["Percent", "50"],
      ["Ins Est", "0.00"],
    ]);
    expect(amountsOf(estimate({ NoBillIns: true }))).toEqual([]);
    expect(noBillOf([estimate(), estimate({ NoBillIns: true })])).toBeNull();
  });

  test("each permission closes its own fields, and a limit goes by the day of the procedure", () => {
    const missing = (permission: string, { day }: { day?: string | undefined } = {}) =>
      permission === "ProcCompleteEdit" || (permission === "ProcCompleteNote" && (day ?? "") < "2026-06-01")
        ? { needs: permission }
        : {};
    const closed = closingOf({
      procedure: { ProcStatus: "C", ProcDate: "2026-05-04", DateEntryC: "2026-07-01", IsLocked: false },
      status: "C",
      estimates: [],
      isOrtho: false,
      isAnyway: false,
      discountType: 0,
      rights: { missing },
      today,
    });
    expect(closed("fee")).toContain("ProcCompleteEdit");
    expect(closed("claimNote")).toContain("ProcCompleteNote");
    expect(closed("diagnosis")).toBeUndefined();
    expect(closed("status")).toBeUndefined();
    expect(closed("discount")).toContain("adjustment");
  });

  test("a claim that isn't sent is open to everybody", () => {
    const missing = () => ({ needs: "Claim Sent Edit" });
    const claim = { ClaimNum: 9, ClaimType: "P", DateSent: "2026-05-05" };
    expect(whyNotAnyway([{ ...claim, ClaimStatus: "W" }], { missing })).toBeUndefined();
    expect(whyNotAnyway([{ ...claim, ClaimStatus: "S" }], { missing })).toContain("Claim Sent Edit");
  });
});

describe("attachments for the claim", () => {
  const kept = (ProcNum: number, more: object = {}) => ({
    ...{ ProcNum, PatNum, ProvNum: 1, ProcCode: `EX${ProcNum}`, State: "Needed", Narrative: null },
    Requirements: [{ Ordinal: 1, Required: ["RB"] }],
    ...{ Missing: ["RB"], DocNums: [], SuggestedDocNums: [], ...more },
  });
  const me = (ProvNum: number | null) => {
    server.features = ["ProcedurePicks", "ProcedureAttachments"];
    server.lists = { ...server.lists, Userods: [{ UserNum: 1, UserName: "Front Desk", ProvNum }] } as never;
    server.answer("GET /procedurelogs/12/Attachments", { body: kept(12), etag: '"a12"' });
    server.answer("GET /procedurelogs", { body: { Items: [], Next: null } });
    server.answer(`GET /patients/${PatNum}/ImagesToChoose`, { body: { PatNum, Images: [] } });
  };

  test("Edit Procedure says whom the claim waits for, and leads to where they are chosen", async () => {
    me(null);
    await open();
    await within(panel()).findByText(/Still missing: radiographs\. Waiting for DOC1/);
    press("Choose");
    await screen.findByRole("button", { name: "Save Draft" });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    // And back.
    await screen.findByRole("complementary", { name: "Edit Procedure" });
  });

  test("nothing stands there where the payers want nothing, or with a server that doesn't keep it", async () => {
    me(null);
    server.features = ["ProcedurePicks"];
    await open();
    expect(within(panel()).queryByText("Attachments for the Claim")).toBeNull();
    expect(server.asked.some(({ path }) => path.endsWith("/Attachments"))).toBe(false);
  });

  test("its own provider is asked at once after a completion, and nobody else", async () => {
    me(1);
    await open();
    press("Set Complete");
    await screen.findByRole("complementary", { name: "Attachments for the Claim" });
    // It was saved, so nobody is asked about it, and it doesn't come back.
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  });

  test("another provider isn't asked", async () => {
    me(2);
    await open();
    press("Set Complete");
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Procedure" })).toBeNull());
    expect(screen.queryByRole("complementary", { name: "Attachments for the Claim" })).toBeNull();
  });
});
