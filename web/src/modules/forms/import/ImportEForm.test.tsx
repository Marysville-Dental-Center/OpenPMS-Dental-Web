// SPDX-License-Identifier: AGPL-3.0-or-later
// An eForm in the import window, and what goes into the chart by itself: what is sent, what is said, and what happens when an answer is lost.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../../api/client";
import { Frame } from "../../../app/Frame";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { fieldName, type Wait, waitWords, wentIn } from "../eform/waits";

giveSizes();

const session = {
  SessionId: "s1",
  CsrfToken: "secret",
  User: { UserNum: 1, UserName: "Fran Dummy" },
  EndsAt: "2030-01-12T22:00:00Z",
  IdleMinutes: 20,
  Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
  Version: "0",
};
const person = (PatNum: number, FName: string) => ({
  PatNum,
  LName: "Demo",
  FName,
  MiddleI: "",
  Preferred: "",
  PatStatus: "Patient",
});
const startOf = () => ({
  PatNum: 912,
  Patient: {
    ...person(912, "Ines"),
    Gender: "Female",
    Position: "Married",
    SSN: "",
    WkPhone: "",
    WirelessPhone: "",
    Email: "ines@example.com",
    PreferContactMethod: "None",
    PreferConfirmMethod: "None",
    PreferRecallMethod: "None",
    StudentStatus: "",
    Address: "",
    Address2: "",
    City: "",
    State: "",
    Zip: "",
    HmPhone: "",
  },
  Note: { ICEName: "", ICEPhone: "" },
  IsAddressSameForFamily: true,
  Members: [person(912, "Ines"), person(911, "Jay")],
  OtherPatients: [],
  Coverages: [],
  InsPendings: [] as object[],
  InsuranceCards: [],
  Allergies: [
    {
      AllergyNum: 1,
      AllergyDefNum: 1,
      Description: "Made-up pills",
      Reaction: "",
      IsActive: true,
      DateTStamp: "2026-11-02T09:00:00-08:00",
    },
  ],
  Problems: [],
  Medications: [],
  ReferredFrom: null,
  PatFields: [],
  Vitalsign: null,
  Covers: { PatNums: [912] },
});
const field = (EFormFieldNum: number, FieldType: string, ValueLabel: string, ValueString: string, more = {}) => ({
  EFormFieldNum,
  FieldType,
  ValueLabel,
  ValueString,
  ...more,
});
const under = { ConditionalParent: "First insurance", ConditionalValue: "New" };
const formOf = () => ({
  EForm: {
    EFormNum: 761,
    PatNum: 912,
    Description: "Registration",
    Status: "None",
    DateTimeShown: "2026-12-29T10:00:00-08:00",
  },
  Fields: [
    field(1, "TextField", "E-mail", "ines.demo@example.com", { DbLink: "Email" }),
    field(2, "CheckBox", "Pills", "", { DbLink: "allergy:Made-up pills" }),
    field(3, "InsPick", "First insurance", "New", { DbLink: "ins1PlanFromList" }),
    field(4, "RadioButtons", "Relationship", "Spouse", { DbLink: "ins1Relat", ...under }),
    field(5, "PatientList", '{"Label":"Subscriber"}', "911", under),
    field(6, "TextField", "Carrier", "Made-up Dental", { DbLink: "ins1CarrierName", ...under }),
    field(7, "TextField", "ID", "EX-4711", { DbLink: "ins1SubscriberID", ...under }),
  ],
  Signatures: [],
  IsAutoImportDue: false,
  IsUnfinished: false,
  IsMinor: false,
});

type Fate = "lost" | [status: number, code: string] | object;
let form: ReturnType<typeof formOf>;
let chart: ReturnType<typeof startOf>;
let row: object;
/** The practice's list, and one entry of the chart by itself. */
let definitions: object[];
let entry: object;
/** What becomes of the saves, by the end of their address, one after the other. */
let fates: { [path: string]: Fate[] };
let asked: { method: string; path: string; body: Record<string, unknown> | undefined; key: string | null }[];
const saves = () => asked.filter(({ path }) => /ImportForm$|^\/inspendings$/.test(path));

async function serve(address: string, { method = "GET", body, headers }: RequestInit = {}) {
  const say = (status: number, answer: unknown) =>
    new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
  const { pathname, searchParams } = new URL(address, "http://x");
  const path = pathname.replace("/api/v1", "");
  const sent = body ? JSON.parse(String(body)) : undefined;
  asked.push({ method, path, body: sent, key: new Headers(headers).get("Idempotency-Key") });
  const fate = (fates[`${method} ${path}`] ?? fates[path])?.shift();
  if (fate === "lost") throw new TypeError("Failed to fetch");
  if (Array.isArray(fate)) {
    const [status, code] = fate;
    return say(status, { type: "about:blank", title: "It went wrong", status, code });
  }
  if (fate) return say(200, fate);
  if (path === "/app/session") return say(200, session);
  if (path === "/auth/me") return say(200, { Permissions: [{ PermType: "AccountModule" }] });
  if (path === "/capabilities") return say(200, { TimeZone: "America/Los_Angeles" });
  if (path === "/patients/Search") return say(200, { Items: [person(912, "Ines")], HasMore: false });
  if (path === "/referencedata")
    return say(200, {
      Items: (searchParams.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: [] })),
      ServerDateTime: new Date().toISOString(),
    });
  if (path === "/accountmodules/912") return say(200, {});
  if (path === "/patients/912/Forms") return say(200, { PatNum: 912, Forms: [row], Covers: { PatNums: [912] } });
  if (path === "/patients/912/FormImport") return say(200, chart);
  if (path === "/patients/912/InsPlansToChoose")
    return say(200, {
      PatNum: 912,
      PatPlans: [],
      InsSubs: [],
      InsPendings: [],
      Family: [person(911, "Jay"), person(912, "Ines")],
    });
  if (path === "/allergydefs") return say(200, { Items: definitions });
  if (path === "/allergies/7") return say(200, entry);
  if (path === "/eforms/761/Whole") return say(200, form);
  if (path === "/inspendings") return say(201, { InsPendingNum: 7 });
  if (path === "/patients/912/ImportForm")
    return say(200, { PatNum: 912, Changed: [], IsEmailLeftOut: false, IsReferralAttached: false, MembersChanged: [] });
  return say(404, { type: "about:blank", title: "None", status: 404, code: "not_found" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-01-12T17:05:30Z") });
  form = formOf();
  chart = startOf();
  row = {
    EFormNum: 761,
    DateTime: "2026-12-29T10:00:00-08:00",
    DateTEdited: null,
    Description: "Registration",
    Status: "Filled",
  };
  fates = {};
  definitions = [{ AllergyDefNum: 1, Description: "Made-up pills" }];
  entry = {};
  asked = [];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal(
    "EventSource",
    class {
      addEventListener() {}
      close() {}
    },
  );
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const openAt = (address: string) => {
  history.replaceState(null, "", address);
  render(<Frame />);
};
const open = async () => {
  openAt("/patients/912/forms?Import=761&Is=eForm");
  return await screen.findByRole("table");
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const lineOf = (name: string) => screen.getByRole("rowheader", { name }).closest("tr") as HTMLElement;
const isTicked = (name: string) => within(lineOf(name)).getByRole<HTMLInputElement>("checkbox").checked;
const importAll = async () => {
  press("Import 3 answers");
  fireEvent.click(await screen.findByRole("button", { name: "Import, and make inactive" }));
};
const atList = () => waitFor(() => expect(location.search).toBe(""));
const pending = {
  PatNum: 912,
  PatNumSubscriber: 911,
  Ordinal: 1,
  CarrierName: "Made-up Dental",
  SubscriberID: "EX4711",
  Relationship: "Spouse",
  EFormNum: 761,
};
const rest = {
  Source: "EForm",
  EFormNum: 761,
  Patient: { Email: "ines.demo@example.com" },
  Health: { Allergies: [{ Do: "Stop", AllergyNum: 1 }] },
  IsImported: true,
};

test("its lines beside the chart; the insurance goes first, then all the rest in one save", async () => {
  await open();
  expect(within(lineOf("Made-up pills")).getByText("Make inactive")).toBeTruthy();
  expect([isTicked("E-mail"), isTicked("Made-up pills"), isTicked("First insurance")]).toEqual([true, true, true]);
  await expectNoAxeFaults();
  press("Import 3 answers");
  // What becomes inactive is named once more, and nothing goes out before a yes.
  const box = within(await screen.findByRole("dialog", { name: "Make it inactive?" }));
  box.getByText("Made-up pills");
  box.getByText(/becomes inactive in the chart/);
  expect(box.queryByText(/The form says/)).toBeNull();
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toEqual([]);
  await importAll();
  await atList();
  expect(saves().map(({ path, body }) => [path, body])).toEqual([
    ["/inspendings", pending],
    ["/patients/912/ImportForm", rest],
  ]);
});

test("an answer that is neither Yes nor No stands there in the patient's words, and the form isn't closed without naming it", async () => {
  const choices = { PickListVis: "Ja|Nein", PickListDb: "Ja|Nein", AutoImport: true };
  form.Fields = [
    field(1, "RadioButtons", "Are you allergic to latex?", "Ja", { DbLink: "allergy:Made-up latex", ...choices }),
  ];
  definitions = [{ AllergyDefNum: 1, Description: "Made-up latex" }];
  const answer = (EFormFieldNum: number, Name: string) => ({ EFormFieldNum, Reason: "by_hand", Name });
  fates = {
    "/chartmodules/912/MedicalHistory": [
      {
        HealthWaiting: {
          Forms: [
            { EFormNum: 761, Allergies: [answer(1, "Made-up latex")], Problems: [answer(9, "Made-up gout")] },
            { EFormNum: 760, Allergies: [answer(1, "Of another form")] },
          ],
        },
      },
    ],
  };
  await open();
  const line = within(lineOf("Made-up latex"));
  for (const words of ["Ja", "Are you allergic to latex?", "Add"]) expect(line.getByText(words)).toBeTruthy();
  expect(line.getByText(/doesn't say for certain/)).toBeTruthy();
  expect(isTicked("Made-up latex")).toBe(false);
  // What only the server knows of has its line too, and another form's isn't here.
  expect(within(lineOf("Made-up gout")).getByText(/waits for a decision/)).toBeTruthy();
  expect(screen.queryByText("Of another form")).toBeNull();
  await expectNoAxeFaults();
  press("Mark as imported");
  const box = within(await screen.findByRole("dialog", { name: "2 answers aren't decided" }));
  for (const name of ["Made-up latex", "Made-up gout"]) box.getByText(name);
  box.getByText(/answered “Ja”, isn't ticked: the chart won't have it/);
  await expectNoAxeFaults();
  fireEvent.click(box.getByRole("button", { name: "Go back" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toEqual([]);
  // Somebody has decided that it is a Yes.
  fireEvent.click(line.getByRole("checkbox"));
  press("Import 1 answer");
  fireEvent.click(await screen.findByRole("button", { name: "Import the others" }));
  await atList();
  expect(saves()[0]?.body).toMatchObject({ Health: { Allergies: [{ Do: "Add", Name: "Made-up latex" }] } });
});

const inChart = (AllergyNum: number, Description: string) => ({
  AllergyNum,
  AllergyDefNum: AllergyNum,
  Description,
  Reaction: "",
  IsActive: true,
  DateTStamp: "2026-11-02T09:00:00-08:00",
});
const noAllergies = field(1, "CheckBox", "I have no allergies", "X", { DbLink: "allergiesNone" });
const aboutLatex = (answer: string) =>
  field(2, "RadioButtons", "Are you allergic to latex?", answer, {
    DbLink: "allergy:Made-up latex",
    PickListVis: "Yes|No",
    PickListDb: "Yes|No",
  });
const wrongForm = () => screen.findByRole("dialog", { name: "Is the form wrong?" });
const goBack = async (box: HTMLElement) => {
  const back = within(box).getByRole("button", { name: "Go back" });
  // Who presses Enter without reading changes nothing.
  expect(document.activeElement).toBe(back);
  fireEvent.click(back);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(saves()).toEqual([]);
  expect(location.search).toContain("Import=761");
};

test("the form says None and the chart keeps what it has: it isn't closed before somebody says that the form is wrong", async () => {
  form.Fields = [noAllergies];
  chart.Allergies = [inChart(1, "Made-up pills"), inChart(2, "Made-up latex")];
  await open();
  for (const name of ["Made-up pills", "Made-up latex"]) fireEvent.click(within(lineOf(name)).getByRole("checkbox"));
  press("Mark as imported");
  const box = await wrongForm();
  within(box).getByText(
    "The form says that the patient has no allergies, but the chart keeps: Made-up pills, Made-up latex.",
  );
  await expectNoAxeFaults();
  await goBack(box);
  press("Mark as imported");
  fireEvent.click(within(await wrongForm()).getByRole("button", { name: "Yes, the form is wrong" }));
  await atList();
  expect(saves().map(({ body }) => body)).toEqual([{ Source: "EForm", EFormNum: 761, IsImported: true }]);
});

test("one of two kept: what becomes inactive is asked about, and then whether the form is wrong", async () => {
  form.Fields = [noAllergies];
  chart.Allergies = [inChart(1, "Made-up pills"), inChart(2, "Made-up latex")];
  await open();
  fireEvent.click(within(lineOf("Made-up latex")).getByRole("checkbox"));
  press("Import 1 answer");
  // Nobody has answered about this one by itself: it is because of the form's "None".
  const stops = within(await screen.findByRole("dialog", { name: "Make it inactive?" }));
  stops.getByText("The form says that the patient has no allergies.");
  fireEvent.click(stops.getByRole("button", { name: "Import, and make inactive" }));
  const box = await wrongForm();
  within(box).getByText("The form says that the patient has no allergies, but the chart keeps: Made-up latex.");
  await goBack(box);
});

test("a form that says None and names one is not closed without the same question", async () => {
  form.Fields = [noAllergies, aboutLatex("Yes")];
  chart.Allergies = [inChart(1, "Made-up pills"), inChart(2, "Made-up latex")];
  await open();
  press("Mark as imported");
  const box = await wrongForm();
  within(box).getByText(
    "The form says that the patient has no allergies, and names all the same: Made-up latex. The chart keeps: Made-up pills.",
  );
  await expectNoAxeFaults();
  await goBack(box);
  press("Mark as imported");
  fireEvent.click(within(await wrongForm()).getByRole("button", { name: "Yes, the form is wrong" }));
  await atList();
  expect(saves()).toHaveLength(1);
});

test("the same where the named one goes into the chart, and for problems", async () => {
  form.Fields = [noAllergies, aboutLatex("Yes"), field(3, "CheckBox", "None", "X", { DbLink: "problemsNone" })];
  definitions = [{ AllergyDefNum: 2, Description: "Made-up latex" }];
  chart.Allergies = [];
  chart.Problems = [
    {
      DiseaseNum: 4,
      DiseaseDefNum: 4,
      Description: "Made-up gout",
      PatNote: "",
      IsActive: true,
      DateTStamp: "2026-11-02T09:00:00-08:00",
    },
  ] as never;
  await open();
  fireEvent.click(within(lineOf("Made-up gout")).getByRole("checkbox"));
  press("Import 1 answer");
  const box = await wrongForm();
  within(box).getByText("The form says that the patient has no allergies, and names all the same: Made-up latex.");
  within(box).getByText("The form says that the patient has no problems, but the chart keeps: Made-up gout.");
  await goBack(box);
});

test("None where the chart has nothing asks nothing", async () => {
  form.Fields = [noAllergies];
  chart.Allergies = [];
  await open();
  press("Mark as imported");
  await atList();
  expect(saves()).toHaveLength(1);
});

test("an insurance without an answer goes again as it was, with its key, before anything else", async () => {
  fates = { "/inspendings": ["lost"] };
  await open();
  await importAll();
  await screen.findByText(/hasn't answered/);
  expect(saves()).toHaveLength(1);
  press("Retry");
  await atList();
  const [first, again, last] = saves();
  expect([again?.key, again?.body]).toEqual([first?.key, first?.body]);
  expect(last?.path).toBe("/patients/912/ImportForm");
  expect(saves()).toHaveLength(3);
});

test("one that the patient has already is as good as added; one that is refused stops the rest", async () => {
  fates = { "/inspendings": [[409, "already_there"]] };
  await open();
  await importAll();
  await atList();
  expect(saves()).toHaveLength(2);
  cleanup();
  asked = [];
  fates = { "/inspendings": [[422, "validation_failed"]] };
  await open();
  await importAll();
  await screen.findByText(/First insurance was not added, and the rest waits/);
  expect(saves()).toHaveLength(1);
});

test("a form that is still being filled can't be imported, nor one of somebody else", async () => {
  form = { ...form, IsUnfinished: true };
  openAt("/patients/912/forms?Import=761&Is=eForm");
  await screen.findByText("This eForm is still being filled");
  cleanup();
  form = { ...formOf(), EForm: { ...formOf().EForm, PatNum: 911 } };
  openAt("/patients/912/forms?Import=761&Is=eForm");
  await screen.findByText("This patient has no such eForm");
});

// ---- By itself ----

const Waits: Wait[] = [
  { EFormFieldNum: 1, Reason: "would_overwrite" },
  { Reason: "not_on_form", Name: "Made-up pills" },
  { EFormFieldNum: 7, Reason: "something_new" },
  { EFormFieldNum: 2, Reason: "by_hand" },
  { EFormFieldNum: 3, Reason: "by_hand" },
];
const byItself = {
  PatNum: 912,
  Filled: ["HmPhone"],
  Added: [{ Kind: "Allergy", Name: "Made-up latex" }],
  Waits,
  IsImported: false,
  IsRepeated: false,
};

test("what is due is asked for once, without a value, and what waits is named, each with its reason", async () => {
  row = { ...row, IsImportDue: true };
  fates = { "/patients/912/ImportForm": [byItself] };
  openAt("/patients/912/forms");
  await screen.findByText(/Went into the chart by itself: filled Home Phone; added Made-up latex \(allergy\)\./);
  expect(saves().map(({ body }) => body)).toEqual([{ Source: "EFormAuto", EFormNum: 761, FromForm: true }]);
  screen.getByText(/The chart has Made-up pills, and the patient's list on the form doesn't\. Ask the patient\./);
  await screen.findByText(
    "Patient information not imported: to be compared with the chart: E-mail. Compare the two, then use Import on the form for what the chart is to have.",
  );
  screen.getByText("ID: please look at this answer.");
  screen.getByText(/2 answers aren't set to go in by itself/);
  await expectNoAxeFaults();
  fireEvent.click(screen.getAllByRole("button", { name: "Import" })[0] as HTMLElement);
  await waitFor(() => expect(location.search).toBe("?Import=761&Is=eForm"));
});

test("nothing is asked where nothing is due, and a lost answer is asked for again with the same key", async () => {
  openAt("/patients/912/forms");
  await screen.findByText("Registration");
  expect(saves()).toEqual([]);
  cleanup();
  row = { ...row, IsImportDue: true };
  fates = { "/patients/912/ImportForm": ["lost", { ...byItself, Waits: [], IsImported: true }] };
  openAt("/patients/912/forms");
  await screen.findByText(/hasn't answered whether its answers went into the chart/);
  press("Retry");
  await screen.findByText(/Went into the chart by itself/);
  const [first, again] = saves();
  expect([again?.key, again?.body]).toEqual([first?.key, first?.body]);
});

test("somebody else was faster: nothing is said; without the right it says so, and the form waits", async () => {
  row = { ...row, IsImportDue: true };
  fates = { "/patients/912/ImportForm": [[409, "import_not_due"]] };
  openAt("/patients/912/forms");
  await waitFor(() => expect(saves()).toHaveLength(1));
  await screen.findByText("Registration");
  expect(screen.queryByText(/into the chart/)).toBeNull();
  cleanup();
  fates = { "/patients/912/ImportForm": [[403, "forbidden"]] };
  openAt("/patients/912/forms");
  await screen.findByText(/nothing went into the chart by itself/);
});

test("every reason has words of its own, and no answer vanishes", () => {
  const all = (
    "would_overwrite differs would_make_inactive none_while_active none_and_named newer_in_chart other not_in_list almost_in_list " +
    "email_on_other_chart unreadable insurance_incomplete insurance_gone medication belongs_together"
  ).split(" ");
  const { others } = waitWords(
    all.map((Reason) => ({ Reason, Name: "X" })),
    () => "",
  );
  expect(new Set(others).size).toBe(all.length);
  for (const one of others) expect(one).not.toMatch(/please look at this answer/);
  const unknown = waitWords([{ Reason: "never_heard_of" }, { Reason: "by_hand" }], () => "");
  expect(unknown.others).toEqual(["An answer: please look at this answer."]);
  expect(unknown.byHand).toMatch(/^One answer isn't/);
  const nothing = { Filled: [], Added: [], Waits: [], IsImported: false };
  expect(wentIn({ ...nothing, IsRepeated: false })).toBe("Nothing went into the chart by itself.");
  expect(wentIn({ ...nothing, IsRepeated: true })).toMatch(/there already/);
  // An insurance without a carrier is added too.
  expect(wentIn({ ...nothing, Added: [{ Kind: "InsPending", Name: "" }], IsRepeated: false })).toBe(
    "Went into the chart by itself: added pending insurance.",
  );
});

test("the import window says what is to be compared, and an address as one thing", async () => {
  const address = (EFormFieldNum: number, DbLink: string, answer: string) =>
    field(EFormFieldNum, "TextField", DbLink, answer, { DbLink });
  form.Fields = [
    field(1, "TextField", "E-mail", "INES@example.com", { DbLink: "Email" }),
    address(8, "Address", "2 Invented Road"),
    address(9, "City", "Sampleton"),
    address(10, "Zip", ""),
  ];
  chart.Patient = { ...chart.Patient, Address: "1 Made-up Street", City: "", Zip: "99999" };
  openAt("/patients/912/forms?Import=761&Is=eForm");
  // The city is empty in the chart, and belongs to another street. The zip that the form lacks would stay beside the new one.
  await screen.findByText(/^To be compared with the chart: Address, City, Zip\./);
  // The tick is the staff's, and what would stay is said above the address, before anybody presses Import.
  const street = screen.getByRole<HTMLInputElement>("checkbox", { name: "Import Address" });
  expect(street.checked).toBe(true);
  const said = screen
    .getByText("Beside the new Address, City the chart's own stays: Zip “99999” (the form gives none).")
    .closest("tr");
  expect(said?.nextElementSibling).toBe(street.closest("tr"));
  await expectNoAxeFaults();
  // Without the city it is the same street question; without both nothing is new.
  fireEvent.click(screen.getByRole("checkbox", { name: "Import City" }));
  screen.getByText("Beside the new Address the chart's own stays: Zip “99999” (the form gives none).");
  fireEvent.click(street);
  expect(screen.queryByText(/Beside the new/)).toBeNull();
});

test("a part that somebody leaves out is named as well, and the phone of the old emergency contact", async () => {
  const text = (number: number, DbLink: string, answer: string) =>
    field(number, "TextField", DbLink, answer, { DbLink });
  form.Fields = [
    text(8, "Address", "2 Invented Road"),
    text(9, "City", "Sampleton"),
    text(10, "ICEName", "Otto Sample"),
  ];
  chart.Patient = { ...chart.Patient, Address: "1 Made-up Street", City: "Oldham Example" };
  chart.Note = { ICEName: "Jay Demo", ICEPhone: "(555) 555-0142" };
  openAt("/patients/912/forms?Import=761&Is=eForm");
  await screen.findByText(
    "Beside the new ICE Name the chart's own stays: ICE Phone “(555) 555-0142” (the form gives none).",
  );
  expect(screen.queryByText(/Beside the new Address/)).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Import City" }));
  screen.getByText("Beside the new Address the chart's own stays: City “Oldham Example” (not ticked).");
});

test("where nothing is written over, nothing is to be compared", async () => {
  form.Fields = [
    field(8, "TextField", "Address", "2 Invented Road", { DbLink: "Address" }),
    field(9, "TextField", "City", "Sampleton", { DbLink: "City" }),
  ];
  // The same street in other letters, and a city that the chart lacks.
  chart.Patient = { ...chart.Patient, Address: "2  INVENTED road" };
  openAt("/patients/912/forms?Import=761&Is=eForm");
  expect((await screen.findAllByText("Sampleton")).length).toBeGreaterThan(0);
  expect(screen.queryByText(/To be compared with the chart/)).toBeNull();
});

test("what waits is named as the chart calls it, and each field once", () => {
  const { toCompare, others } = waitWords(
    [
      { Reason: "would_overwrite", EFormFieldNum: 8 },
      { Reason: "belongs_together", EFormFieldNum: 9 },
      { Reason: "belongs_together", EFormFieldNum: 9 },
      { Reason: "newer_in_chart", Name: "Made-up pills" },
    ],
    (number) => fieldName(number === 8 ? "Address" : "ICEName", "Where do you live?"),
  );
  expect(toCompare).toMatch(/^Patient information not imported: to be compared with the chart: Address, ICE Name\. /);
  expect(others).toHaveLength(1);
  expect(fieldName("misc", "Where do you live?")).toBe("Where do you live?");
});

// ---- A name that the chart has as "Other" already ----

const kiwi = { AllergyNum: 7, AllergyDefNum: 3, Description: "Other", Reaction: "Kiwi", IsActive: true };
/** What goes out beside the import, in its order. */
const sentTo = (path: RegExp) => asked.filter((one) => one.method !== "GET" && path.test(one.path));
const openKiwi = async () => {
  form.Fields = [field(8, "TextField", "Others", "kiwi", { DbLink: "allergiesOther" })];
  chart.Allergies = [{ ...kiwi, DateTStamp: "2026-11-02T09:00:00-08:00" }];
  definitions = [{ AllergyDefNum: 3, Description: "Other" }];
  entry = { ...kiwi };
  openAt("/patients/912/forms?Import=761&Is=eForm");
  return screen.findByRole<HTMLInputElement>("checkbox", {
    name: /^Add this name to the practice's list.*Kiwi$/,
  });
};

test("in the chart as Other already: nothing to do, and with the tick the list gets the name and the entry becomes it", async () => {
  const tick = await openKiwi();
  expect(tick.checked).toBe(false);
  screen.getByText(/The chart has it as “Other”, in the patient's own words/);
  screen.getByRole("button", { name: "Mark as imported" });
  await expectNoAxeFaults();
  fireEvent.click(tick);
  fates = {
    "POST /allergydefs": [{ AllergyDefNum: 44, Description: "Kiwi" }],
    "/allergies/7/Convert": [{ ...kiwi, AllergyDefNum: 44, Reaction: "" }],
    "/patients/912/ImportForm": [{ PatNum: 912 }],
  };
  press("Import 1 answer");
  await waitFor(() => expect(sentTo(/ImportForm$/)).toHaveLength(1));
  expect(sentTo(/^\/allerg/).map(({ path, body }) => [path, body])).toEqual([
    ["/allergydefs", { Description: "Kiwi" }],
    ["/allergies/7/Convert", { AllergyDefNum: 44 }],
  ]);
  expect(sentTo(/ImportForm$/)[0]?.body?.Health).toBeUndefined();
});

test("the second of the two fails: it is said, nothing is lost, and Retry sends only the second", async () => {
  fireEvent.click(await openKiwi());
  fates = {
    "POST /allergydefs": [{ AllergyDefNum: 44, Description: "Kiwi" }],
    "/allergies/7/Convert": [[403, "forbidden"], { ...kiwi, AllergyDefNum: 44, Reaction: "" }],
    "/patients/912/ImportForm": [{ PatNum: 912 }],
  };
  press("Import 1 answer");
  await screen.findByText(
    /“Kiwi” is in the practice's list now, and the chart still has it as “Other”, in the patient's own words\./,
  );
  expect(sentTo(/ImportForm$/)).toHaveLength(0);
  press("Retry");
  await waitFor(() => expect(sentTo(/ImportForm$/)).toHaveLength(1));
  expect(sentTo(/^\/allergydefs$/)).toHaveLength(1);
  expect(sentTo(/Convert$/)).toHaveLength(2);
});

test("it can be left as Other, and the rest goes in; a lost answer that was done isn't done twice", async () => {
  fireEvent.click(await openKiwi());
  fates = {
    "POST /allergydefs": [{ AllergyDefNum: 44, Description: "Kiwi" }],
    "/allergies/7/Convert": [[403, "forbidden"]],
    "/patients/912/ImportForm": [{ PatNum: 912 }],
  };
  press("Import 1 answer");
  fireEvent.click(await screen.findByRole("button", { name: "Leave it as “Other”" }));
  await waitFor(() => expect(sentTo(/ImportForm$/)).toHaveLength(1));
  expect(sentTo(/Convert$/)).toHaveLength(1);
  cleanup();
  asked = [];
  fireEvent.click(await openKiwi());
  fates = {
    "POST /allergydefs": ["lost", { AllergyDefNum: 44, Description: "Kiwi" }],
    "/allergies/7/Convert": ["lost"],
    "/patients/912/ImportForm": [{ PatNum: 912 }],
  };
  press("Import 1 answer");
  await screen.findByText(/The server hasn't answered/);
  press("Retry");
  await waitFor(() => expect(sentTo(/Convert$/)).toHaveLength(1));
  const [first, again] = sentTo(/^\/allergydefs$/);
  expect(again?.key).toBe(first?.key);
  // It was done, and only the answer was lost.
  entry = { ...kiwi, AllergyDefNum: 44, Reaction: "" };
  await waitFor(() => expect(screen.getByRole("button", { name: "Retry" }).getAttribute("aria-disabled")).toBeNull());
  press("Retry");
  await waitFor(() => expect(sentTo(/ImportForm$/)).toHaveLength(1));
  expect(sentTo(/Convert$/)).toHaveLength(1);
});
