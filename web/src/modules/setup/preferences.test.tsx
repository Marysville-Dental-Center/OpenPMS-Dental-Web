// SPDX-License-Identifier: AGPL-3.0-or-later
// Preferences: what is stored for what stands on the page, what is refused, and the page against the made-up settings.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { find } from "./entries";
import {
  conflictsIn,
  type Draft,
  faultsOf,
  findSettings,
  questionsOf,
  rowOf,
  savingOf,
  withChange,
} from "./preferences/edit";
import { infos } from "./preferences/infos.data";
import { addressOfPage, pages, reasonFault } from "./preferences/pages";
import { isOn, isSame, minutesOf, type Row, type See, shownOf, storedOf, timeValue } from "./preferences/rows";
import { snapshotText } from "./preferences/Snapshots";
import { openAt } from "./testing";

giveSizes();

const row = <Kind extends Row["kind"]>(name: string, _kind: Kind) => rowOf(name) as Extract<Row, { kind: Kind }>;
const seeing = (values: Record<string, string> = {}): See => ({
  now: (name) => values[name] ?? "",
  hasClinics: false,
  isProgramOn: () => false,
  isWorksLinked: false,
  hasFees: () => true,
  isCode: (code) => code.startsWith("EX"),
});
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("every setting stands on one page, and each page has its address", () => {
  const names = pages.flatMap(({ groups }) =>
    groups.flatMap(({ rows }) => rows.flatMap((one) => (one.kind === "way" ? [] : [one.name]))),
  );
  expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
  expect(new Set(pages.map(addressOfPage)).size).toBe(pages.length);
});

test("switches that are stored in another way", () => {
  expect(isOn(row("PatientSelectUsesSearchButton", "switch"), "0")).toBe(true);
  expect(["0", "1", "2"].map((value) => isOn(row("AgingProcLifo", "switch"), value))).toEqual([true, true, false]);
  expect(["9", "10"].map((value) => isOn(row("DxIcdVersion", "switch"), value))).toEqual([false, true]);
  expect(isOn(row("ScheduleCopyOn", "switch"), "1")).toBe(true);
});

test("numbers, blank ones, and one that is shown as one more", () => {
  const days = row("ClaimPaymentNoShowZeroDate", "number");
  expect([shownOf(days, "1"), shownOf(days, "-1"), storedOf(days, "2"), storedOf(days, "")]).toEqual([
    "2",
    "",
    "1",
    "-1",
  ]);
  expect(storedOf(row("SalesTaxPercentage", "number"), "4.712")).toBe("4.712");
  const planned = row("PlannedApptDaysPast", "number");
  expect([shownOf(planned, "-1"), storedOf(planned, ""), storedOf(planned, "365")]).toEqual(["", "-1", "365"]);
  const fault = (name: string, value: string) => faultsOf({ [name]: { value, before: null } }, seeing())[name];
  expect(fault("ApptAutoRefreshRange", "-2")).toBe("It must be a number, -1 to 600.");
  expect(fault("ApptAutoRefreshRange", "")).toMatch(/must be a number/);
  expect(fault("AppointmentWithoutProcsDefaultLength", "")).toBeUndefined();
  expect(fault("MedDefaultStopDays", "1.5")).toBe("It must be a number, 0 or more.");
  expect(fault("DiscountPlanExamCodes", "EX001,NO1")).toBe("There is no procedure code NO1.");
  expect(fault("PopupsDisableTimeSpan", "3.25:00:00")).toMatch(/invalid/);
  expect(fault("ImagingDefaultScaleValue", "100 2 mm")).toBeUndefined();
  expect(fault("ImagingDefaultScaleValue", "100 21 mm")).toBeTruthy();
  const windowing = (black: string, white: string) =>
    Object.keys(
      faultsOf(
        { ImageWindowingMin: { value: black, before: null }, ImageWindowingMax: { value: white, before: null } },
        seeing({ ImageWindowingMin: black, ImageWindowingMax: white }),
      ),
    );
  expect(windowing("64", "192")).toEqual([]);
  expect(windowing("192", "64")).toEqual(["ImageWindowingMin", "ImageWindowingMax"]);
  expect(windowing("64", "256")).toEqual(["ImageWindowingMax"]);
});

test("times have a day that means nothing", () => {
  const run = row("ClaimSnapshotRunTime", "time");
  expect(timeValue(run, 23 * 60 + 30, "2027-01-12")).toBe("1881-01-01 23:30:00");
  expect(timeValue(row("DynamicPayPlanRunTime", "time"), 540, "2027-01-12")).toBe("2027-01-12 09:00:00");
  expect(minutesOf("2018-01-01 08:00:00")).toBe(480);
  expect(isSame(run, "1881-01-01 23:30:00", "2026-05-05 23:30:00")).toBe(true);
  // A time is needed only for what runs by itself.
  const late = { value: "1", before: "0" };
  expect(faultsOf({ RepeatingChargesAutomated: late }, seeing({ RepeatingChargesAutomated: "1" }))).toEqual({
    RepeatingChargesAutomatedTime: "Repeating charge time must be a valid time.",
  });
});

test("adjustment reason codes", () => {
  expect([reasonFault(""), reasonFault("97, co-16 ,B7"), reasonFault("PR - 1")]).toEqual([null, null, null]);
  expect(reasonFault("97,XX-16")).toMatch(/Not a valid Claim Adjustment Reason Code entry: XX-16/);
});

test("only what was changed is sent, with what was there", () => {
  const stored: Record<string, string> = { ApptsAllowOverlap: "1", ClaimPaymentNoShowZeroDate: "1" };
  const storedIn = (one: Row) => stored[one.name] ?? null;
  const overlap = row("ApptsAllowOverlap", "switch");
  let draft: Draft = withChange({}, overlap, "0", storedIn);
  expect(withChange(draft, overlap, "1", storedIn)).toEqual({});
  draft = withChange(draft, row("ScheduleCopyMinutes", "number"), "30", storedIn);
  expect(savingOf(draft)).toEqual({
    Items: [{ PrefName: "ApptsAllowOverlap", ValueString: "0", ValueOld: "1" }],
    ProgramSettings: [{ SettingKey: "ScheduleCopyMinutes", SettingValue: "30", ValueOld: null }],
  });
});

test("what somebody else changed meanwhile", () => {
  const draft: Draft = {
    ApptsAllowOverlap: { value: "0", before: "1" },
    OrthoDefaultMonthsTreat: { value: "30", before: "24" },
    MedDefaultStopDays: { value: "9", before: "7" },
  };
  const now: Record<string, string> = {
    ApptsAllowOverlap: "0",
    OrthoDefaultMonthsTreat: "18",
    MedDefaultStopDays: "7",
  };
  const { names, anew } = conflictsIn(draft, (one) => now[one.name] ?? null);
  expect(names).toEqual(["OrthoDefaultMonthsTreat"]);
  expect(anew).toEqual({
    OrthoDefaultMonthsTreat: { value: "30", before: "18" },
    MedDefaultStopDays: { value: "9", before: "7" },
  });
});

test("the signals are turned off with a question only", () => {
  const off: Draft = { ProcessSigsIntervalInSecs: { value: "0", before: "10" } };
  expect(questionsOf(off, seeing({ ProcessSigsIntervalInSecs: "0", SignalInactiveMinutes: "0" }))[0]?.text).toMatch(
    /kiosks/,
  );
  const slow: Draft = { ProcessSigsIntervalInSecs: { value: "70", before: "10" } };
  expect(questionsOf(slow, seeing({ ProcessSigsIntervalInSecs: "70", SignalInactiveMinutes: "1" }))).toHaveLength(1);
});

test("a setting is found by its words, here and in all of Setup", () => {
  const [family] = findSettings("masked social", seeing());
  expect(family).toBeUndefined();
  expect(findSettings("mask social", seeing()).map(({ page }) => page.id)).toEqual(["family"]);
  expect(find("appointments allow overlap")[0]).toMatchObject({
    where: "Setup > Preferences > Appointment - General",
    address: "/setup/preferences/appointment",
  });
  // What depends on a feature shows with it only.
  expect(findSettings("super family sorting", seeing())).toEqual([]);
});

test("changes of several pages are saved together", async () => {
  const { last } = openAt("/setup/preferences/appointment");
  await screen.findByRole("heading", { name: "Appointment - General" });
  await expectNoAxeFaults();
  type("Appointment without procedures default length in minutes", "20");
  // Appointments require procedures, so it can't be changed.
  expect(screen.getByLabelText("Appointment without procedures default length in minutes")).toHaveProperty(
    "readOnly",
    true,
  );
  fireEvent.click(screen.getByRole("switch", { name: /^Appointments require procedures/ }));
  type("Appointment without procedures default length in minutes", "700");
  expect(screen.getByText("Was: 30")).toBeTruthy();
  fireEvent.click(screen.getByRole("link", { name: "Ortho" }));
  await screen.findByRole("heading", { name: "Ortho", level: 2 });
  type("Default months treatment", "30");
  expect(screen.getByText("3 changed")).toBeTruthy();
  press("Save");
  // What is wrong stands on another page; the bar leads there.
  fireEvent.click(await screen.findByRole("link", { name: /^Appointment without procedures/ }));
  await screen.findByText("It must be a number, 5 to 600, or blank.");
  await expectNoAxeFaults();
  type("Appointment without procedures default length in minutes", "20");
  press("Save");
  await screen.findByText("The preferences are saved.");
  const items = (last("POST /api/v1/preferences/Save")?.body?.Items ?? []) as { PrefName: string }[];
  expect(items.map(({ PrefName }) => PrefName).sort()).toEqual([
    "AppointmentWithoutProcsDefaultLength",
    "ApptsRequireProc",
    "OrthoDefaultMonthsTreat",
  ]);
  await waitFor(() => expect(screen.queryByText(/changed$/)).toBeNull());
});

test("what a setting can do to what is there already is asked after the save", async () => {
  const { last } = openAt("/setup/preferences/family-insurance", { has: ["Setup", "InsPlanChangeAssign"] });
  await screen.findByRole("heading", { name: "Family - Insurance" });
  fireEvent.click(screen.getByRole("switch", { name: /^Insurance plans default to assignment/ }));
  press("Save");
  const ask = within(await screen.findByRole("dialog"));
  ask.getByText(/render payment to the patient.*How many subscribers have it otherwise can't be told before\./);
  fireEvent.click(ask.getByRole("button", { name: "Change them" }));
  await screen.findByText("Subscribers changed: 412");
  expect(last("POST /api/v1/inssubs/SetAllAssignBen")?.body).toEqual({ AssignBen: false });
});

test("someone else changed the same one", async () => {
  const { last, lists } = openAt("/setup/preferences/ortho");
  await screen.findByRole("heading", { name: "Ortho", level: 2 });
  type("Default months treatment", "30");
  const months = lists.Prefs?.find((one) => (one as { PrefName: string }).PrefName === "OrthoDefaultMonthsTreat");
  Object.assign(months ?? {}, { ValueString: "18" });
  press("Save");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save mine" }));
  await screen.findByText("The preferences are saved.");
  expect(last("POST /api/v1/preferences/Save")?.body?.Items).toEqual([
    { PrefName: "OrthoDefaultMonthsTreat", ValueString: "30", ValueOld: "18" },
  ]);
});

test("languages, codes and a custom word", async () => {
  const { last } = openAt("/setup/preferences/miscellaneous");
  await screen.findByRole("heading", { name: "Main Window - Miscellaneous" });
  const own = screen.getByLabelText("Add a custom language");
  fireEvent.change(own, { target: { value: "Sign language" } });
  fireEvent.keyDown(own, { key: "Enter" });
  press("Remove Declined to Specify");
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The preferences are saved.");
  expect(last("POST /api/v1/preferences/Save")?.body?.Items).toEqual([
    { PrefName: "LanguagesUsedByPatients", ValueString: "spa,Sign language", ValueOld: "spa,Declined to Specify" },
    { PrefName: "LanguagesIndicateNone", ValueString: "", ValueOld: "Declined to Specify" },
  ]);
});

test("every page is there, and one who may not change them sees them", async () => {
  openAt("/setup/preferences", { has: [] });
  await screen.findByText(/You may look at it only: it needs/);
  for (const one of pages.filter(({ isShown }) => !isShown)) {
    fireEvent.click(screen.getByRole("link", { name: one.name, current: one.id === "main-window" ? "page" : false }));
    await screen.findByRole("heading", { name: one.title, level: 2 });
  }
  expect(screen.queryByText(/changed$/)).toBeNull();
});

test("what the Windows app says about a setting can be read, and is found by its words", async () => {
  // Each text belongs to a setting that is there.
  expect(Object.keys(infos).filter((name) => !rowOf(name))).toEqual([]);
  expect(find("triple")).toEqual([]);
  expect(find("triple", infos)[0]).toMatchObject({ about: expect.stringContaining("triple click") });
  expect(findSettings("triple", seeing(), infos)[0]?.count).toBe(1);
  openAt("/setup/preferences/ortho");
  const button = await screen.findByRole("button", { name: "About Visit Codes" });
  expect(button.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(button);
  const text = screen.getByRole("region", { name: "About Visit Codes" });
  expect(text.textContent).toMatch(/periodic maintenance visits/);
  await expectNoAxeFaults();
  fireEvent.click(button);
  expect(screen.queryByRole("region", { name: "About Visit Codes" })).toBeNull();
});

test("the claim snapshots say whether the run time counts, and how the server's job went", async () => {
  const job = { JobNum: 1, JobType: "ClaimSnapshot", Enabled: true, Settings: {} };
  const ran = { ...job, LastRunAt: "2027-01-11T23:30:00-08:00", LastRunState: "Succeeded" };
  const { routes } = openAt("/setup/preferences/family", {
    has: ["Setup", "WorkflowSetup"],
    features: [["/workflow/jobs", "ClaimSnapshot"]],
    lists: { Prefs: [{ PrefName: "ClaimSnapshotEnabled", ValueString: "1" }] },
  });
  routes["GET /api/v1/workflow/jobs"] = () => ({ Items: [ran], Next: null });
  await screen.findByText(/^A snapshot is taken when a claim is created; the run time is not used/);
  const trigger = screen.getByLabelText<HTMLSelectElement>("Claim Snapshot Trigger");
  const at = [...trigger.options].findIndex(({ textContent }) => textContent === "Service - Specific Time");
  fireEvent.change(trigger, { target: { value: trigger.options[at]?.value } });
  await screen.findByText("The OpenPMS API takes claim snapshots at this time. Last run: 01/11/2027 11:30 PM (done).");
  const see = { now: (name: string) => (name === "ClaimSnapshotEnabled" ? "1" : "Service") };
  const say = (jobs: object[] | undefined, features: string[], isRead: boolean | null = true) =>
    snapshotText(see, { jobs, features, isRead } as Parameters<typeof snapshotText>[1], String);
  const on = ["ClaimSnapshot"];
  expect(say([], [])).toMatch(/does not take claim snapshots yet/);
  expect(say(undefined, on)).toMatch(/Workflow Setup shows its last run/);
  expect(say([], on)).toMatch(/has no claim snapshot job yet/);
  expect(say([{ ...job, Enabled: false }], on)).toMatch(/is paused/);
  expect(say([job], on)).toMatch(/has not run yet/);
  expect(say([], on, null)).toMatch(/could not be reached/);
  expect(snapshotText({ now: () => "0" }, { jobs: [], features: [], isRead: true }, String)).toMatch(/are off/);
});
