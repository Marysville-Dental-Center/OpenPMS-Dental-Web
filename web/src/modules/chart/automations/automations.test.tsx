// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Schemas } from "../../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, PatNum, procedure } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";
import { type Automation, doingOf, mayRun, Quiet } from "./steps";

giveSizes();

const automation = (more: Partial<Automation>): Automation => ({
  AutomationNum: 1,
  Description: "",
  Autotrigger: "ProcedureComplete",
  ProcCodes: "EX002, EX005",
  AutoAction: "PopUp",
  SheetDefNum: null,
  CommType: null,
  MessageContent: "",
  AptStatus: "None",
  AppointmentTypeNum: null,
  PatStatus: "Patient",
  ...more,
});

test("it is asked only where an automation is set up for the step, and for procedures with one of its codes", () => {
  const all = [automation({})];
  expect(mayRun(all, { Trigger: "ProcedureComplete", ProcCodes: ["EX001", "EX005"] })).toBe(true);
  expect(mayRun(all, { Trigger: "ProcedureComplete", ProcCodes: ["EX001"] })).toBe(false);
  expect(mayRun(all, { Trigger: "ProcedureComplete" })).toBe(false);
  expect(mayRun(all, { Trigger: "ApptComplete" })).toBe(false);
  expect(mayRun([automation({ Autotrigger: "ApptComplete", ProcCodes: "" })], { Trigger: "ApptComplete" })).toBe(true);
});

test("a form or a letter is offered, and one whose layout is gone is said", () => {
  const form = { Description: "Made-up consent" };
  const lists = { form: (number: number | null | undefined) => (number ? form : undefined) } as Parameters<
    typeof doingOf
  >[1];
  const textOf = (more: Partial<Automation>) => {
    const doing = doingOf(automation(more), lists);
    return "text" in doing ? doing.text : doing.kind;
  };
  expect(textOf({ AutoAction: "ShowConsentForm", SheetDefNum: 7, Description: "After a crown" })).toBe(
    'After a crown: have the consent form signed "Made-up consent".',
  );
  expect(textOf({ AutoAction: "ShowExamSheet" })).toBe(
    "fill in the exam sheet. The practice doesn't have this layout any more.",
  );
  expect(doingOf(automation({ AutoAction: "PrintReferralLetter", SheetDefNum: 7 }), lists)).toMatchObject({
    kind: "form",
    SheetDefNum: 7,
    isToReferral: true,
  });
  expect(textOf({ AutoAction: "SetApptASAP" })).toBe("Invalid appointment for automation.");
  expect(textOf({ AutoAction: "PopUp", MessageContent: "Look" })).toBe("Look");
  // It is about prescriptions, and none was written.
  expect(textOf({ AutoAction: "PrintRxInstruction" })).toBe("nothing");
});

test("a message can be quiet for ten minutes, for this patient", () => {
  const quiet = new Quiet();
  expect(quiet.take(1, 912, 0)).toBe(true);
  expect(quiet.take(1, 912, 9 * 60_000)).toBe(false);
  expect(quiet.take(1, 913, 9 * 60_000)).toBe(true);
  expect(quiet.take(1, 912, 10 * 60_000)).toBe(true);
});

// ---- Through the page ------------------------------------------------------------------------------------------------------------------

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.lists = { prefs: { AllowSettingProcsComplete: "1" } };
  const rights = ["ProcComplCreate", "ProcCompleteStatusEdit"];
  server.permissions = rights.map((PermType) => ({ PermType }) as Partial<Schemas["AuthPermission"]>);
  server.chart = makeChart({ ProgressNotes: [procedure(codes.crown, "TP", {}, { ObjectNum: 12 })] });
  server.answer("POST /procedurelogs/ChangeStatus", { body: { Items: [{ CodeNum: codes.crown }], Warnings: [] } });
});
afterEach(closeChart);

const setComplete = async () => {
  await openChart(server);
  fireEvent.contextMenu(within(screen.getByRole("treegrid")).getByText("Treatment 2"));
  fireEvent.click(screen.getByRole("menuitem", { name: "Set Complete" }));
  await screen.findByText("Set Complete: 1 procedure.");
};
const asked = () => server.asked.filter(({ path }) => path === "/automations/ToRun");

test("after Set Complete: a message to read, then a commlog to save; what the API doesn't name doesn't happen", async () => {
  server.lists = {
    ...server.lists,
    Automations: [
      automation({ AutomationNum: 1, MessageContent: "Give the made-up leaflet." }),
      automation({ AutomationNum: 2, MessageContent: "Its condition isn't met." }),
      automation({ AutomationNum: 3, AutoAction: "CreateCommlog", MessageContent: "Crown was placed." }),
    ],
  };
  server.answer("GET /automations/ToRun", {
    body: { Items: [1, 3].map((AutomationNum) => ({ AutomationNum, ReferralNum: null })) },
  });
  server.answer("POST /commlogs", { status: 201, body: {} });
  await setComplete();
  const said = await screen.findByRole("dialog", { name: "Automation" });
  expect(said.textContent).toContain("Give the made-up leaflet.");
  expect(said.textContent).not.toContain("condition");
  await expectNoAxeFaults(said);
  fireEvent.click(within(said).getByRole("button", { name: "OK" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save the commlog" }));
  await waitFor(() => expect(server.saves).toHaveLength(2));
  expect(server.saves[1]?.body).toMatchObject({ PatNum, Note: "Crown was placed.", Mode_: "None" });
  expect(asked().map(({ query }) => query.get("ProcCodes"))).toEqual(["EX002"]);
});

test("each form opens in a tab of its own, a letter with whom it goes to", async () => {
  server.lists = {
    ...server.lists,
    SheetDefs: [{ SheetDefNum: 7, SheetType: "Consent", Description: "Made-up layout" }],
    Automations: [
      automation({ AutomationNum: 1, AutoAction: "ShowConsentForm", SheetDefNum: 7 }),
      automation({ AutomationNum: 2, AutoAction: "PrintReferralLetter", SheetDefNum: 7 }),
    ],
  } as never;
  const Items = [
    { AutomationNum: 1, ReferralNum: null },
    { AutomationNum: 2, ReferralNum: 5 },
  ];
  server.answer("GET /automations/ToRun", { body: { Items } });
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  await setComplete();
  const said = await screen.findByRole("dialog", { name: "Automation" });
  for (const button of within(said).getAllByRole("button", { name: "Open the form" })) fireEvent.click(button);
  expect(open.mock.calls.map(([address]) => address)).toEqual([
    `/forms/0?SheetDefNum=7&PatNum=${PatNum}`,
    `/forms/0?SheetDefNum=7&PatNum=${PatNum}&ReferralNum=5`,
  ]);
  open.mockRestore();
});

test("where the stock is counted, what the completed procedures took of it is asked about, if they wait for it", async () => {
  server.lists = {
    ...server.lists,
    ForkSettings: [{ SettingKey: "InventoryTrackingEnabled", SettingValue: "1" }],
  } as never;
  server.answer("POST /procedurelogs/ChangeStatus", {
    body: { Items: [{ ProcNum: 12, CodeNum: codes.crown }], Warnings: [] },
  });
  const Procs = [{ ProcNum: 12, IsAwaiting: true, Held: [], Defaults: [] }];
  server.answer("GET /supplyprocpendings/Materials", { body: { Procs, Supplies: [], Lots: [] } });
  await setComplete();
  await screen.findByRole("complementary", { name: "Materials Used" });
});

test("without an automation for it nothing is asked", async () => {
  server.lists = { ...server.lists, Automations: [automation({ ProcCodes: "EX001" })] };
  await setComplete();
  expect(asked()).toEqual([]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("who may not restrict scheduling: it is skipped, with its line in the audit trail", async () => {
  server.lists = { ...server.lists, Automations: [automation({ AutoAction: "PatRestrictApptSchedTrue" })] };
  server.answer("GET /automations/ToRun", { body: { Items: [{ AutomationNum: 1, ReferralNum: null }] } });
  await setComplete();
  await waitFor(() => expect(server.saves).toHaveLength(2));
  expect(server.saves[1]).toMatchObject({
    path: "/audit/trail/Lines",
    body: { Lines: [{ Kind: "PatientSchedulingBlocked", PatNum, Change: "Restrict" }] },
  });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("when the API can't say what is to run, that is said, and the procedure stays complete", async () => {
  server.lists = { ...server.lists, Automations: [automation({})] };
  server.answer("GET /automations/ToRun", server.refuse("internal", {}, 500));
  await setComplete();
  const said = await screen.findByRole("dialog", { name: "Automation" });
  expect(said.textContent).toContain("What the practice has set up to happen by itself");
});

const runs = (AutoAction: Automation["AutoAction"], more: Partial<Automation> = {}) => {
  server.lists = { ...server.lists, Automations: [automation({ AutoAction, ...more })] };
  server.answer("GET /automations/ToRun", { body: { Items: [{ AutomationNum: 1, ReferralNum: null }] } });
};
const mayRestrict = () => {
  server.permissions = [...server.permissions, { PermType: "PatientApptRestrict" }];
};

test("the patient's scheduling is restricted by itself after the procedure", async () => {
  mayRestrict();
  runs("PatRestrictApptSchedTrue");
  server.answer("POST /patrestrictions", { status: 201, body: {} });
  await setComplete();
  await waitFor(() => expect(server.saves).toHaveLength(2));
  expect(server.saves[1]).toMatchObject({
    path: "/patrestrictions",
    body: { PatNum, PatRestrictType: "ApptSchedule" },
  });
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a restriction is taken away with the version that was just read", async () => {
  mayRestrict();
  runs("PatRestrictApptSchedFalse");
  server.answer("GET /patrestrictions", { body: { Items: [{ PatRestrictionNum: 31, PatNum }] } });
  server.answer("GET /patrestrictions/31", { body: { PatRestrictionNum: 31, PatNum }, etag: '"r5"' });
  server.answer("DELETE /patrestrictions/31", { status: 204 });
  await setComplete();
  await waitFor(() => expect(server.saves).toHaveLength(2));
  expect(server.saves[1]?.path).toBe("/patrestrictions/31");
  expect(server.saves[1]?.headers.get("If-Match")).toBe('"r5"');
});

test("the patient gets another status; with appointments to come it stays, and that is said", async () => {
  runs("ChangePatStatus", { PatStatus: "Inactive" });
  server.answer(`POST /patients/${PatNum}/SetStatus`, server.refuse("future_appointments", {}, 409));
  await setComplete();
  const said = await screen.findByRole("dialog", { name: "Automation" });
  expect(said.textContent).toContain("has scheduled appointments in the future, so the status stays");
  expect(server.saves[1]?.body).toEqual({ PatStatus: "Inactive", Reason: "Automation" });
});
