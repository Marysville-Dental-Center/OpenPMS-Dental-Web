// SPDX-License-Identifier: AGPL-3.0-or-later
// The small lists of Setup, each through its page: a row is added, changed and deleted. What goes out is held against the API's specification
// (tests-requests.ts), so a member that the server doesn't take is found here; a change sends only what was changed, and a change and a deletion go
// with the version that was read.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Frame } from "../../app/Frame";
import { giveSizes } from "../../ui/testing";

giveSizes();
vi.setConfig({ testTimeout: 30_000 });

type Row = Record<string, unknown>;
interface Sent {
  name: string;
  body: Row | undefined;
  ifMatch: string | null;
}
interface Case {
  address: string;
  /** Of the API: "/counties", and the name of its number. */
  path: string;
  key: string;
  /** Where the rows come from: a list of the practice, or the answer of `GET path`. */
  list?: string;
  /** The one that is there already, and what it is called on the page. */
  row: Row;
  opens: string | RegExp;
  /** What is typed for a new one, and what the server gets. Left out where another test adds one. */
  typed?: Readonly<Record<string, string>>;
  made?: Row;
  /** Left out where other tests change and delete one. */
  change?: readonly [label: string, value: string, body: Row];
  lists?: Record<string, readonly Row[]>;
}

const cases: Readonly<Record<string, Case>> = {
  counties: {
    address: "/lists/places?view=counties",
    path: "/counties",
    key: "CountyNum",
    list: "Counties",
    row: { CountyNum: 11, CountyName: "Example", CountyCode: "7" },
    opens: "Example",
    typed: { "County Name": "Sample", "County Code": "9" },
    made: { CountyName: "Sample", CountyCode: "9" },
    change: ["County Code", "8", { CountyCode: "8" }],
  },
  states: {
    address: "/lists/places?view=states",
    path: "/stateabbrs",
    key: "StateAbbrNum",
    list: "StateAbbrs",
    row: { StateAbbrNum: 11, Description: "Example State", Abbr: "EX", MedicaidIDLength: 0 },
    opens: "Example State",
    typed: { Description: "Sample State", Abbreviation: "SA" },
    made: { Description: "Sample State", Abbr: "SA" },
    change: ["Abbreviation", "ES", { Abbr: "ES" }],
  },
  manufacturers: {
    address: "/setup/ehr?view=manufacturers",
    path: "/drugmanufacturers",
    key: "DrugManufacturerNum",
    list: "DrugManufacturers",
    row: { DrugManufacturerNum: 11, ManufacturerName: "Example Works", ManufacturerCode: "EXW" },
    opens: "Example Works",
    typed: { "Manufacturer Name": "Sample Works", "Manufacturer Code": "SAW" },
    made: { ManufacturerName: "Sample Works", ManufacturerCode: "SAW" },
    change: ["Manufacturer Code", "EXX", { ManufacturerCode: "EXX" }],
  },
  "drug units": {
    address: "/setup/ehr?view=units",
    path: "/drugunits",
    key: "DrugUnitNum",
    list: "DrugUnits",
    row: { DrugUnitNum: 11, UnitIdentifier: "ml", UnitText: "milliliter" },
    opens: "ml",
    typed: { "Unit Identifier": "mg", "Unit Text": "milligram" },
    made: { UnitIdentifier: "mg", UnitText: "milligram" },
    change: ["Unit Text", "a milliliter", { UnitText: "a milliliter" }],
  },
  vaccines: {
    address: "/setup/ehr?view=vaccines",
    path: "/vaccinedefs",
    key: "VaccineDefNum",
    list: "VaccineDefs",
    row: { VaccineDefNum: 11, VaccineName: "Made-up vaccine", CVXCode: "900", DrugManufacturerNum: null },
    opens: "Made-up vaccine",
    typed: { "CVX Code": "901", "Vaccine Name": "Another one" },
    made: { CVXCode: "901", VaccineName: "Another one", DrugManufacturerNum: null },
    change: ["CVX Code", "902", { CVXCode: "902" }],
  },
  "provider keys": {
    address: "/setup/ehr?view=providers",
    path: "/ehrprovkeys",
    key: "EhrProvKeyNum",
    row: { EhrProvKeyNum: 11, LName: "Example", FName: "Dora", YearValue: 26, ProvKey: "abc" },
    opens: "Example, Dora",
    typed: { "Last Name": "Example", "First Name": "Dora", Year: "27" },
    made: { LName: "Example", FName: "Dora", YearValue: 27, ProvKey: "" },
    change: ["Provider Key", "abd", { ProvKey: "abd" }],
    lists: { Providers: [{ ProvNum: 1, LName: "Example", FName: "Dora", Abbr: "DOC1" }] },
  },
  "educational resources": {
    address: "/setup/ehr?view=education",
    path: "/eduresources",
    key: "EduResourceNum",
    row: {
      EduResourceNum: 11,
      DiseaseDefNum: 5,
      MedicationNum: null,
      SmokingSnoMed: "",
      LabResultID: "",
      LabResultName: "",
      LabResultCompare: "",
      ResourceUrl: "https://example.com/one",
    },
    opens: /Made-up problem/,
    change: ["Resource URL", "https://example.com/three", { ResourceUrl: "https://example.com/three" }],
    lists: { DiseaseDefs: [{ DiseaseDefNum: 5, DiseaseName: "Made-up problem" }] },
  },
  autographs: {
    address: "/setup/manage/e-mail?view=autographs",
    path: "/emailautographs",
    key: "EmailAutographNum",
    list: "EmailAutographs",
    row: { EmailAutographNum: 11, Description: "Short", EmailAddress: "desk@example.com", AutographText: "Regards" },
    opens: "Short",
    typed: { Description: "Long", "Autograph Text": "Kind regards" },
    made: { Description: "Long", EmailAddress: "", AutographText: "Kind regards" },
    change: ["Email address", "office@example.com", { EmailAddress: "office@example.com" }],
  },
  "email templates": {
    address: "/setup/manage/e-mail?view=templates",
    path: "/emailtemplates",
    key: "EmailTemplateNum",
    list: "EmailTemplates",
    row: { EmailTemplateNum: 11, Description: "Welcome", Subject: "", BodyText: "", TemplateType: "Regular" },
    opens: "Welcome",
    typed: { Description: "Thank you", Subject: "Thank you", Body: "For your visit" },
    made: { Description: "Thank you", Subject: "Thank you", BodyText: "For your visit", TemplateType: "Regular" },
  },
  "appointment rules": {
    address: "/setup/appointments/appointment-rules",
    path: "/appointmentrules",
    key: "AppointmentRuleNum",
    list: "AppointmentRules",
    row: { AppointmentRuleNum: 11, RuleDesc: "One device", CodeStart: "EX001", CodeEnd: "EX002", IsEnabled: true },
    opens: /One device/,
    typed: { Description: "Another device", "Code Start": "EX001", "Code End": "EX002" },
    made: { RuleDesc: "Another device", CodeStart: "EX001", CodeEnd: "EX002", IsEnabled: true },
    lists: {
      ProcedureCodes: [
        { CodeNum: 1, ProcCode: "EX001", Descript: "", AbbrDesc: "" },
        { CodeNum: 2, ProcCode: "EX002", Descript: "", AbbrDesc: "" },
      ],
    },
  },
  "appointment fields": {
    address: "/setup/appointments/appointment-field-defs",
    path: "/apptfielddefs",
    key: "ApptFieldDefNum",
    list: "ApptFieldDefs",
    row: { ApptFieldDefNum: 11, FieldName: "Ride", FieldType: "Text", PickList: "", ItemOrder: 0 },
    opens: "Ride",
    typed: { "Field Name": "Interpreter" },
    made: { FieldName: "Interpreter", FieldType: "Text" },
  },
  "procedure colors": {
    address: "/setup/appointments/proc-colors",
    path: "/procapptcolors",
    key: "ProcApptColorNum",
    list: "ProcApptColors",
    row: { ProcApptColorNum: 11, CodeRange: "EX001", ColorText: -1, ShowPreviousDate: false },
    opens: "EX001",
    typed: { "Code Range": "EX002,EX110-EX190" },
    made: { CodeRange: "EX002,EX110-EX190", ColorText: -0x1000000, ShowPreviousDate: false },
  },
  "payer IDs": {
    address: "/setup/insurance/payer-ids",
    path: "/electids",
    key: "ElectIDNum",
    list: "ElectIDs",
    row: { ElectIDNum: 11, PayorID: "00001", CarrierName: "Sample Insurance", CommBridge: "None", Comments: "" },
    opens: "Sample Insurance",
    typed: { "Payer ID": "00002", "Carrier Name": "Trial Insurance" },
    made: { PayorID: "00002", CarrierName: "Trial Insurance", IsMedicaid: false, Comments: "" },
  },
  "imaging devices": {
    address: "/setup/imaging/devices",
    path: "/imagingdevices",
    key: "ImagingDeviceNum",
    list: "ImagingDevices",
    row: { ImagingDeviceNum: 11, Description: "Sensor 1", ComputerName: "", TwainName: "", ItemOrder: 3 },
    opens: "Sensor 1",
    typed: { Description: "Sensor 2", "Twain Name": "Made-up driver" },
    made: {
      Description: "Sensor 2",
      ComputerName: "",
      DeviceType: "TwainRadiograph",
      TwainName: "Made-up driver",
      ShowTwainUI: false,
      ItemOrder: 4,
    },
  },
  "ortho hardware": {
    address: "/setup/chart/ortho",
    path: "/orthohardwarespecs",
    key: "OrthoHardwareSpecNum",
    list: "OrthoHardwareSpecs",
    row: {
      OrthoHardwareSpecNum: 11,
      OrthoHardwareType: "Bracket",
      Description: "Metal",
      ItemColor: -1,
      IsHidden: false,
      ItemOrder: 0,
    },
    opens: "Metal",
    typed: { Description: "Clear" },
    made: { Description: "Clear", OrthoHardwareType: "Bracket", ItemOrder: 1 },
  },
  "filing codes": {
    address: "/setup/insurance/insurance-filing-codes",
    path: "/insfilingcodes",
    key: "InsFilingCodeNum",
    list: "InsFilingCodes",
    row: { InsFilingCodeNum: 11, Descript: "Commercial", EclaimCode: "CI", ItemOrder: 0, GroupType: null },
    opens: "Commercial",
    typed: { Description: "Made-up kind", "Eclaim Code": "ZZ" },
    made: { Descript: "Made-up kind", EclaimCode: "ZZ" },
  },
  "insurance categories": {
    address: "/setup/insurance/insurance-categories",
    path: "/covcats",
    key: "CovCatNum",
    list: "CovCats",
    row: { CovCatNum: 11, Description: "Basic", DefaultPercent: 80, CovOrder: 0, IsHidden: false, EbenefitCat: "None" },
    opens: "Basic",
    typed: { Description: "Special", "Default Percent": "40" },
    made: { Description: "Special", DefaultPercent: 40, CovOrder: 1 },
  },
};

let sent: Sent[];
let now: Case;
let version: number;
beforeEach(() => {
  sent = [];
  version = 1;
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  vi.stubGlobal("fetch", serve);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function serve(address: string, { method = "GET", headers, body }: RequestInit = {}) {
  const { pathname, searchParams } = new URL(address, "http://localhost");
  const path = pathname.replace("/api/v1", "");
  const say = (answer: unknown, status = 200) =>
    new Response(answer === undefined ? null : JSON.stringify(answer), {
      status: answer === undefined ? 204 : status,
      headers: { "Content-Type": "application/json", ETag: `"${version}"` },
    });
  const User = { UserNum: 1, UserName: "Fran Dummy" };
  if (path === "/app/session")
    return say({
      SessionId: "s1",
      CsrfToken: "c",
      User,
      EndsAt: "2030-01-01T00:00:00Z",
      IdleMinutes: 20,
      Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
      Version: "0",
    });
  if (path === "/auth/me")
    return say({
      User,
      Permissions: ["Setup", "EmailSend"].map((PermType) => ({ PermType })),
      Clinics: { Enabled: false, ClinicNums: [] },
    });
  if (path === "/capabilities") return say({ TimeZone: "America/Los_Angeles", Parts: [] });
  if (path === "/referencedata")
    return say({
      Items: (searchParams.get("Lists") ?? "").split(",").map((Name) => ({
        Name,
        Version: crypto.randomUUID(),
        Rows: Name === now.list ? [now.row] : (now.lists?.[Name] ?? []),
      })),
      ServerDateTime: "2027-01-12T11:59:00-08:00",
    });
  if (method !== "GET") {
    const ifMatch = new Headers(headers).get("If-Match");
    sent.push({ name: `${method} ${path}`, body: typeof body === "string" ? JSON.parse(body) : undefined, ifMatch });
    version += 1;
    return method === "DELETE" ? say(undefined) : say({ ...now.row, [now.key]: 12 }, method === "POST" ? 201 : 200);
  }
  if (path === `${now.path}/11`) return say(now.row);
  return path === now.path ? say({ Items: [now.row], Next: null }) : say({ Items: [] });
}

/** The fields of the panel, or of the row's form, by their label; a required one has a star behind it. */
const field = (label: string) =>
  screen.findByLabelText(new RegExp(`^${label.replace(/[()]/g, "\\$&")}( ?\\*.*)?$`), { selector: "input, textarea" });
/** The first, where the page has several of this name. */
const press = async (name: string | RegExp) => {
  const [first] = await screen.findAllByRole("button", { name });
  fireEvent.click(first as HTMLElement);
};
test.each(Object.entries(cases))("%s: one is added, one changed, one deleted", async (_, one) => {
  now = one;
  history.replaceState(null, "", one.address);
  render(<Frame />);
  await screen.findAllByRole("button", { name: one.opens });
  const asked = (at: number) => waitFor(() => expect(sent.length).toBe(at + 1)).then(() => sent[at]);
  const labels = Object.entries(one.typed ?? {});
  if (labels.length > 0) {
    // "Add", or "Add a county": other buttons beside it add something else.
    await press(/^Add( an? .*)?$/);
    for (const [label, value] of labels) fireEvent.change(await field(label), { target: { value } });
    await press("Save");
    expect(await asked(0)).toEqual({
      name: `POST ${one.path}`,
      body: expect.objectContaining(one.made),
      ifMatch: null,
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  }
  if (!one.change) return;

  const before = sent.length;
  const [label, value, body] = one.change;
  await press(one.opens);
  fireEvent.change(await field(label), { target: { value } });
  const read = `"${version}"`;
  await press("Save");
  expect(await asked(before)).toEqual({ name: `PUT ${one.path}/11`, body, ifMatch: read });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());

  await press(one.opens);
  await press("Delete");
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  expect(await asked(before + 1)).toEqual({
    name: `DELETE ${one.path}/11`,
    body: undefined,
    ifMatch: `"${version - 1}"`,
  });
});
