// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Procedure, through the page, against a made-up server.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, PatNum, procedure, today } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import { closingOf, whyNotAnyway } from "./closing";
import { bodyOf, changesOf, dayToComplete } from "./editing";
import { amountsOf, noBillOf } from "./estimates";

giveSizes();

const everyRight = [
  "AdjustmentCreate",
  "ClaimSentEdit",
  "InsWriteOffEdit",
  "ProcComplCreate",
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
const windowOf = (own: Partial<Schemas["Procedure"]> = {}, more: object = {}) => ({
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
    const Entries = [{ CodeNum: codes.crown, ToothNum: "8", Surf: "", Pick: 0 }];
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
