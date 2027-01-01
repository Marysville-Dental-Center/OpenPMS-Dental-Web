// SPDX-License-Identifier: AGPL-3.0-or-later
// The two reports that are read and not run.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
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
