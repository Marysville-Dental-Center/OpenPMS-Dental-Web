// SPDX-License-Identifier: AGPL-3.0-or-later
// The rules of the one list of alerts.
import { expect, test } from "vitest";
import { partsOf, textOf } from "../../../app/recordNames";
import {
  canDelete,
  countNew,
  isMine,
  type Line,
  linesOf,
  needsSetup,
  notByHand,
  type Program,
  readText,
  type Workflow,
  type WorkflowLine,
} from "./alerts";
import { addressOf, labelled, referencesOf, resourceOf, subjectOf, unnamed, withNames } from "./names";
import { programTab, programTarget, workflowTarget } from "./target";

const item = (AlertItemNum: number, more: Partial<Program> = {}): Program => ({
  AlertItemNum,
  Description: `Alert ${AlertItemNum}`,
  Type: "Generic",
  Actions: ["MarkAsRead"],
  IsRead: false,
  SecDateTEntry: `2027-01-${String(AlertItemNum).padStart(2, "0")}T08:00:00-08:00`,
  ...more,
});
const alert = (AlertNum: number, more: Partial<Workflow> = {}): Workflow => ({
  AlertNum,
  Kind: "NeedsPerson",
  Severity: "Warning",
  State: "Open",
  Title: `Workflow ${AlertNum}`,
  Occurrences: 1,
  DateTimeRaised: "2027-01-10T08:00:00-08:00",
  ...more,
});
const none = new Map();
const first = (items: readonly Program[], alerts: readonly Workflow[] = []) => linesOf(items, alerts, none)[0] as Line;

test("alerts that say the same are one line, which is read when all of them are", () => {
  const same = { Description: "The same" };
  const items = [item(1, { ...same, IsRead: true }), item(2, same), item(3, { ...same, FKey: 9 })];
  const [other, line] = linesOf(items, [], none);
  expect(other?.key).toBe("3");
  expect(line).toMatchObject({ key: "1", nums: [1, 2], unread: [2], isNew: true });
  expect(countNew(items, [])).toBe(2);
  expect(countNew([item(4, { Type: "ClinicsChangedInternal" })], [])).toBe(0);
});

test("what is new stands first, in each half the latest; what is resolved isn't there", () => {
  const items = [item(5), item(20, { IsRead: true })];
  const alerts = [
    alert(1, { State: "Acknowledged", DateTimeLastOccurred: "2027-01-25T08:00:00-08:00" }),
    alert(2),
    alert(3, { State: "Resolved" }),
  ];
  const lines = linesOf(items, alerts, none);
  expect(lines.map(({ key }) => key)).toEqual(["W2", "5", "W1", "20"]);
  expect(lines.map(readText)).toEqual(["New", "New", "Acknowledged", "Read"]);
  expect(countNew(items, alerts)).toBe(2);
});

test("records by name: only whole words, with a capital where a sentence begins", () => {
  const References = [{ Kind: "Claim" as const, Num: 12, Text: "claim 12", Name: "the claim of Model, Carla" }];
  const parts = partsOf("claim 12 and claim 123. Look at claim 12.", References);
  expect(textOf(parts)).toBe("The claim of Model, Carla and claim 123. Look at the claim of Model, Carla.");
  expect(parts.filter(({ of }) => of)).toHaveLength(2);
  const withheld = [{ ...References[0], Withheld: true } as (typeof References)[number]];
  expect(textOf(partsOf("claim 12", withheld))).toBe("claim 12");
  expect(labelled("PatNum: 2, claim #7, patient 5, $12").map(({ Kind, Num }) => [Kind, Num])).toEqual([
    ["Claim", 7],
    ["Patient", 2],
  ]);
});

test("what an alert is about, where its title doesn't say it", () => {
  const Claim = {
    Kind: "Claim" as const,
    Num: 12,
    Text: "",
    Name: "the claim of Model, Carla",
    Subject: "Model, Carla",
  };
  const of = alert(1, { ActionKeys: { ClaimNum: 12, PatNum: 440 }, Resource: "/claims/12", References: [Claim] });
  const references = referencesOf(of);
  expect(references.map(({ Kind, Num }) => [Kind, Num])).toEqual([
    ["Claim", 12],
    ["Patient", 440],
  ]);
  expect(unnamed(references)).toEqual([{ Kind: "Patient", Num: 440 }]);
  const names = new Map([
    ["Patient 440", { Kind: "Patient" as const, Num: 440, Text: "patient #440", Name: "Model, Carla" }],
  ]);
  // The patient stands in the claim's name already.
  expect(subjectOf(withNames(references, names), "An unpaid claim")).toBe("Model, Carla");
  expect(subjectOf(references, "About Model, Carla")).toBe("");
});

test("where Open leads: the action first, then the code, what it is about, the run, the job", () => {
  const to = (more: Partial<Workflow>) => workflowTarget(alert(1, more))?.address ?? null;
  const Resource = "/supplies/40";
  expect(to({ Action: "OpenClaim", ActionKeys: { ClaimNum: 7 }, Resource })).toBe("/claims/7");
  // An action without its number goes by what the alert is about.
  expect(to({ Action: "OpenClaim", ActionKeys: { PatNum: 7 }, Resource })).toBe("/supplies?supply=40");
  expect(to({ Action: "OpenTask", ActionKeys: { TaskNum: 8 }, TaskNum: 9 })).toBe("/tasks/8");
  expect(to({ Action: "OpenSetup", ActionKeys: { SetupWindow: "Providers" } })).toBe("/lists/providers");
  expect(to({ Action: "OpenSetup", ActionKeys: { SetupWindow: "WindowsAccounts" } })).toBe(
    "/setup/security?view=accounts",
  );
  // What has no page here goes by what the alert is about.
  expect(to({ Action: "OpenSetup", ActionKeys: { SetupWindow: "ClearinghouseConnectors" }, Resource })).toBe(
    "/supplies?supply=40",
  );
  expect(to({ Code: "charges_stopped.5", Resource: "/workflow/runs/6" })).toBe("/billing/charges?run=5");
  expect(to({ Resource: "/api/v1/workflow/runs/6" })).toBe("/workflow?run=6");
  expect(to({ Resource: "/carecredit/responses" })).toBe("/billing/card-transactions?view=carecredit");
  expect(to({ Resource: "/ledgersaves/3" })).toBe("/billing/card-transactions?save=3");
  expect(to({ Resource: "/unknown/3", RunNum: 4, JobNum: 2 })).toBe("/workflow?run=4");
  expect(to({ JobNum: 2 })).toBe("/workflow?tab=jobs");
  expect(to({})).toBeNull();
  // What a patient said on a form is decided at that form, and what their health history leaves out at the medical page.
  const References = [
    { Kind: "Patient", Num: 912, PatNum: 912 },
    { Kind: "EForm", Num: 761, PatNum: 912 },
  ] as never;
  expect(to({ Code: "eform_import.761", References })).toBe("/patients/912/forms?Import=761&Is=eForm");
  expect(to({ Code: "eform_import.761" })).toBeNull();
  const account = { Action: "OpenPatient", ActionKeys: { PatNum: 912 } } as const;
  expect(to({ Code: "health_history_left_out.912", ...account })).toBe("/patients/912/medical");
  expect(to({ State: "Resolved", Resource })).toBeNull();
  expect(resourceOf("/supplies/40/../1")).toBeNull();
  expect(resourceOf("https://www.example.com/supplies/1")).toBeNull();
});

test("the program's own open what they say, if they may be opened, and each has its part of the list", () => {
  const opens = (FormToOpen: NonNullable<Program["FormToOpen"]>, FKey = 0) =>
    item(1, { Actions: ["OpenForm"], FormToOpen, FKey });
  expect(programTarget(opens("FormApptEdit", 301))?.address).toBe("/appointments/301");
  expect(programTarget(opens("FormApptEdit"))).toBeNull();
  expect(programTarget(item(1, { FormToOpen: "FormApptEdit", FKey: 301 }))).toBeNull();
  expect(programTab(opens("FormOnlinePayments"))).toBe("patients");
  // A window of a service that isn't there opens nowhere.
  expect(programTarget(opens("FormWebForms"))).toBeNull();
  expect(programTab(opens("FormWebForms"))).toBe("patients");
  expect(programTab(item(1))).toBe("system");
});

test("names open where a double click on them does", () => {
  const one = { Num: 5, Text: "", Name: "x" };
  expect(addressOf({ ...one, Kind: "Procedure", PatNum: 440 })).toBe("/patients/440/chart");
  expect(addressOf({ ...one, Kind: "Era" })).toBe("/insurance/eras?era=5");
  expect(addressOf({ ...one, Kind: "Claim", IsGone: true })).toBeNull();
  expect(addressOf({ ...one, Kind: "Carrier" })).toBeNull();
});

test("who may: a recipient without the permission, and what nobody does by hand", () => {
  const lines = (more: Partial<Workflow>) => [first([], [alert(1, more)]) as WorkflowLine];
  expect(needsSetup(lines({}))).toBe(true);
  expect(needsSetup(lines({ RecipientPermission: "InventoryAdjust" }))).toBe(false);
  expect(needsSetup([...lines({ RecipientUserNum: 1 }), ...lines({})])).toBe(true);
  expect(notByHand(lines({ Kind: "Stock" })[0] as Line)).toMatch(/goes away by itself/);
  expect(notByHand(lines({})[0] as Line)).toBeUndefined();
  expect(canDelete(first([item(1, { Actions: ["Delete"] })]))).toBe(true);
  expect(canDelete(first([item(1)]))).toBe(false);
});

test("Mine: what waits for this user, or for the provider whom they are", () => {
  const me = { UserNum: 1, ProvNum: 3 };
  const of = (For: Workflow["For"]) => isMine(first([], [alert(1, { For: For ?? null })]), me);
  expect([of({ UserNum: 1 }), of({ ProvNum: 3 }), of({ UserNum: 2 }), of(null)]).toEqual([true, true, false, false]);
  expect(isMine(first([], [alert(1, { For: { ProvNum: null, UserNum: null } })]), { UserNum: 1, ProvNum: null })).toBe(
    false,
  );
});
