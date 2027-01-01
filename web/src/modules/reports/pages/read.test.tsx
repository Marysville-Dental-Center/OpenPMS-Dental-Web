// SPDX-License-Identifier: AGPL-3.0-or-later
// The two reports that are read and not run.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { whyNotNext } from "../EraClaims";
import { type Answers, type Asked, refuse, serve } from "../testing";

giveSizes();

let asked: Asked[];
let answers: Answers;
let queries: string[];
const era = (EtransNum: number, more = {}) => ({
  EtransNum,
  DateTimeTrans: "2027-01-10T04:10:00-08:00",
  PayerName: "Example Dental Plan",
  PatientName: "Mockup, Ada",
  Status: "Finalized",
  IsApproved: false,
  InsPaid: 90,
  UnknownAmounts: [],
  ClinicNums: [],
  Sums: { InsPayEst: 100.1, InsPayAmt: 90, WriteOffEst: 20, WriteOff: 20 },
  ...more,
});

beforeEach(() => {
  cleanup();
  let eras = [era(700), era(701, { UnknownAmounts: ["InsPaid"], InsPaid: 0, PatientName: "(3)" })];
  answers = {
    "GET /capabilities": () => ({
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "core", Resources: [{ Path: "/procedurelogs", Since: "1.0", Features: ["OpenedReports"] }] }],
    }),
    "GET /etrans835s/AutoProcessed": () => ({ Items: eras, ItemsNext: null }),
    "POST /etranss/AcknowledgeEras": ({ EtransNums }) => {
      eras = eras.filter((one) => !(EtransNums as number[]).includes(one.EtransNum));
    },
    "GET /refattaches/ProcTrack": () => ({
      Items: [
        {
          RefAttachNum: 1,
          PatNum: 912,
          LName: "Mockup",
          FName: "Ada",
          MiddleI: "B",
          Preferred: "Addie",
          ReferralLName: "Specimen",
          ReferralFName: "Alex",
          ReferralMName: "",
          CodeNum: 1,
          RefDate: "2027-01-02",
          DateProcComplete: null,
          RefToStatus: "InTreatment",
        },
      ],
      Count: 1,
      Next: null,
    }),
  };
  asked = serve(
    () => [{ PermType: "Reports" }],
    () => answers,
    { ProcedureCodes: [{ CodeNum: 1, ProcCode: "EX001", Descript: "Example procedure", LaymanTerm: "Example" }] },
  );
  queries = [];
  const fetched = globalThis.fetch;
  vi.stubGlobal("fetch", (address: string, how: RequestInit) => {
    queries.push(address);
    return fetched(address, how);
  });
});

const open = async (slug: string, title: string) => {
  history.replaceState(null, "", `/reports/${slug}`);
  render(<Frame />);
  return await screen.findByRole("grid", { name: title });
};
const reads = (path: string) =>
  queries.filter((one) => one.includes(path)).map((one) => Object.fromEntries(new URL(one, "http://x").searchParams));

test("ERAs that were posted by themselves are acknowledged, and the opening is entered once", async () => {
  const grid = await open("eras-automatically-processed", "ERAs Automatically Processed");
  const [first, ...others] = reads("/AutoProcessed");
  expect(first).toEqual({ DateFrom: "2027-01-12", DateTo: "2027-01-12", Opened: "true" });
  expect(others).toEqual([{ DateFrom: "2027-01-05", DateTo: "2027-01-12" }]);
  const row = within(grid).getByText("Mockup, Ada").closest("[role=row]") as HTMLElement;
  expect(row.textContent).toContain("100.1090.0010.10");
  // What can't be read isn't nothing.
  const other = within(grid).getByText("(3)").closest("[role=row]") as HTMLElement;
  expect(other.querySelector("[data-column=eraPaid]")?.textContent).toBe("");
  await expectNoAxeFaults();
  fireEvent.pointerDown(row.firstElementChild as Element, { pointerType: "mouse", button: 0 });
  fireEvent.click(screen.getByRole("button", { name: "Acknowledge" }));
  expect(await screen.findByText("1 ERA acknowledged")).toBeTruthy();
  expect(asked.find(({ name }) => name === "POST /etranss/AcknowledgeEras")?.body).toEqual({ EtransNums: [700] });
  await waitFor(() => expect(within(grid).queryByText("Mockup, Ada")).toBeNull());
  expect(reads("/AutoProcessed").filter(({ Opened }) => Opened)).toHaveLength(1);
});

test("nothing is read when the opening can't be entered", async () => {
  answers["GET /etrans835s/AutoProcessed"] = () => refuse(503, "audit_unavailable");
  history.replaceState(null, "", "/reports/eras-automatically-processed");
  render(<Frame />);
  expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
  expect(reads("/AutoProcessed").every(({ Opened }) => Opened)).toBe(true);
});

test("who was referred for what, and the way to the referral", async () => {
  const grid = await open("referred-procedure-tracking", "Referred Procedure Tracking");
  const row = within(grid).getByText("Mockup, 'Addie' Ada B");
  for (const text of ["Specimen, Alex", "Example", "In Treatment"]) expect(within(grid).getByText(text)).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(screen.getByLabelText("Show Completed Procedures"));
  await waitFor(() => expect(reads("/ProcTrack").at(-1)).toMatchObject({ WithCompleted: "true" }));
  fireEvent.doubleClick(row);
  await waitFor(() => expect(location.pathname).toMatch(/^\/patients\/912/));
});

/** One of the three claims is entered, and another insurance waits for it. */
const claimsOf = () => {
  const name = (LName: string, FName: string) => ({ LName, FName, MiddleName: "", Suffix: "" });
  const claim = (ClpSegmentIndex: number, Patient: object, more: object) => ({
    ClpSegmentIndex,
    Patient,
    DateServiceFrom: "2027-01-04",
    DateServiceTo: "2027-01-04",
    Paid: 60,
    UnknownAmounts: [],
    IsEntered: false,
    MayBeEntered: false,
    IsSupplemental: false,
    CarcHolds: [],
    Procedures: [],
    Claim: null,
    Sums: null,
    UnsentClaims: [],
    ...more,
  });
  const reason = (Descript: string, Amount: number) => ({
    Group: { Code: "CO", Descript: "Contractual Obligations" },
    Reason: { Code: "45", Descript },
    Amount,
    UnknownAmounts: [],
  });
  const matched = (ClaimNum: number, ClaimStatus: string) => ({
    ClaimNum,
    PatNum: 912,
    ClinicNum: null,
    ClaimType: "P",
    ClaimStatus,
  });
  return [
    claim(10, name("Mockup", "Ada"), {
      IsEntered: true,
      Claim: matched(81, "R"),
      Sums: { InsPayEst: 70, InsPayAmt: 60, WriteOffEst: 12, WriteOff: 12 },
      UnsentClaims: [{ ClaimNum: 82, ClaimStatus: "H", PlanNum: 2 }],
      Procedures: [
        { SegmentIndex: 12, CodeBilled: "EX001", Adjustments: [] },
        {
          SegmentIndex: 14,
          CodeBilled: "EX002",
          Adjustments: [reason("Above the allowed fee", 12), reason("Copay", 8)],
        },
      ],
    }),
    claim(20, name("Stencil", "Dan"), {
      Claim: matched(83, "S"),
      Procedures: [{ SegmentIndex: 22, CodeBilled: "EX003", Adjustments: [] }],
      CarcHolds: [{ Group: "CO", Reason: "97", SegmentIndex: 22 }],
    }),
    claim(30, name("Nobody", "Pat"), {}),
  ];
};

test("the next insurance: what waits to be sent already isn't processed once more", () => {
  const why = (...statuses: string[]) =>
    whyNotNext({
      ...claimsOf()[0],
      IsEntered: true,
      Claim: { ClaimNum: 81, ClaimStatus: "R" },
      UnsentClaims: statuses.map((ClaimStatus, at) => ({ ClaimNum: at + 1, ClaimStatus, PlanNum: 1 })),
    } as unknown as Parameters<typeof whyNotNext>[0]);
  expect(why("H")).toBeUndefined();
  expect(why("W", "H")).toBeUndefined();
  expect(why("W")).toMatch(/wait to be sent already/);
  expect(why()).toMatch(/no unsent claims/);
});

test("the claims of a marked ERA: what came of each, why less was paid, and what the next insurance still gets", async () => {
  answers["GET /etranss/700/Era"] = () => ({
    Choices: [],
    ChoicesWords: null,
    Message: { TransactionSet: "0001", Claims: claimsOf() },
  });
  answers["POST /etranss/700/NextInsuranceClaims"] = ({ Answers }) =>
    Answers
      ? { ClaimNums: [82], Sent: [82] }
      : refuse(409, "question", {
          question: {
            code: "next_insurance_claims",
            text: "Send the claims of the next insurance?",
            choices: [
              { value: "WaitingToSend", label: "Change to waiting to send" },
              { value: "Send", label: "Send now" },
            ],
          },
        });
  const grid = await open("eras-automatically-processed", "ERAs Automatically Processed");
  const mark = (text: string, at: HTMLElement) =>
    fireEvent.pointerDown(within(at).getByText(text).closest("[role=row]")?.firstElementChild as Element, {
      pointerType: "mouse",
      button: 0,
    });
  mark("Mockup, Ada", grid);
  const claims = await screen.findByRole("grid", { name: "Claims of this ERA" });
  const row = (text: string) => within(claims).getByText(text).closest("[role=row]")?.textContent;
  expect(row("Mockup, Ada")).toContain("60.0070.0060.0010.0012.0012.000.00");
  expect(row("Stencil, Dan")).toContain("CO-97 on procedure EX003");
  expect(row("Nobody, Pat")).toContain("No Claim Attached");
  const next = () => screen.getByRole("button", { name: /^Process Unsent Claims/ });
  expect(next().getAttribute("aria-disabled")).toBe("true");
  mark("Stencil, Dan", claims);
  await screen.findByText("The payer gives no reasons for this claim.");
  expect(next().getAttribute("aria-disabled")).toBe("true");
  mark("Mockup, Ada", claims);
  const reasons = await screen.findByRole("grid", { name: "Claim Procedure Adjustments" });
  expect(within(reasons).getByText("Above the allowed fee").closest("[role=row]")?.textContent).toContain("1EX002");
  await expectNoAxeFaults();
  fireEvent.click(next());
  const question = await screen.findByRole("dialog");
  fireEvent.click(within(question).getByText("Send now"));
  const ok = within(question).queryByRole("button", { name: "OK" });
  if (ok) fireEvent.click(ok);
  await screen.findByText("1 claim of the next insurance sent");
  expect(asked.filter(({ name }) => name.endsWith("NextInsuranceClaims")).map(({ body }) => body)).toEqual([
    { ClpSegmentIndex: 10, ClaimNum: 81 },
    { ClpSegmentIndex: 10, ClaimNum: 81, Answers: { next_insurance_claims: "Send" } },
  ]);
});
