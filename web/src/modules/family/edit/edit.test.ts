// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit patient: what is read and typed, what is required, every step before the save, and what the save sends.
import { expect, test } from "vitest";
import { timeAt } from "../../../app/clock";
import { missingIn } from "../../../app/rights";
import type { Day } from "../../../ui/dates";
import { checked, isToCheck, notChecked, prepare } from "./address";
import { readDayTime, sentDayTime } from "./dates";
import { type Draft, draftOf, isBirthdateHidden, keepShown, showDayTime } from "./draft";
import { runSave, type Tools } from "./flow";
import { appointmentsGone, optOutNote, refusalOf } from "./refusals";
import { checkRelationship, defaultRelationships, newRelationship, ofPatient } from "./relationships";
import { aboutOf, ageOn, ageText, requiredFields } from "./required";
import { boxesToSend, ownValues } from "./same";
import { saveOf } from "./save";
import { billingSameLock, clinicBillingType, locksOf, referredFromLock, saveLock, sectionsOf } from "./sections";
import { type Answered, nextStep } from "./steps";
import { editingOf, editLists, refused, today, windowOf } from "./testing";
import {
  declinedRace,
  leaveSsn,
  leaveZip,
  phoneTyped,
  shortRaces,
  textOk,
  toggleRace,
  townOf,
  typed,
  zipChoices,
} from "./typing";

type Editing = ReturnType<typeof editingOf>;
const step = (editing: Editing, answered: Answered = {}) => nextStep(editing, answered);
const textOf = (editing: Editing, answered?: Answered) => {
  const next = step(editing, answered);
  return "text" in next ? next.text : next.kind;
};
const sent = ({ before, now, isNew, lists }: Editing) =>
  saveOf(before, now, { lists, today, timeAt: inPortland, isNew });
/** The practice's clock. The computer that runs this may be in any other zone. */
const inPortland = (day: Day, minutes: number) => timeAt(day, minutes, "America/Los_Angeles");

// ---- Reading and typing ----

test("the answer becomes what is typed: dates as they are written, the number with dashes, keys as 0", () => {
  const answer = windowOf(
    { EhrPatient: { DischargeDate: "2027-03-09T00:00:00-08:00" }, CommOptOuts: { Text: ["All"], Email: [] } },
    {
      DateTimeDeceased: "2027-03-09T14:05:00-08:00",
      SecProv: null,
      AskToArriveEarly: 15,
      DateFirstVisit: "0001-01-01",
    },
  );
  expect(draftOf(answer, editLists())).toMatchObject({
    Birthdate: "05/02/1980",
    SSN: "900-00-0001",
    DateFirstVisit: "",
    DischargeDate: "03/09/2027",
    DateTimeDeceased: "03/09/2027 2:05 PM",
    AskToArriveEarly: "15",
    SecProv: 0,
    StudentStatus: "N",
    IsOutOfTexts: true,
    IsOutOfEmail: false,
  });
});

test("a patient who was just started is stored as deleted and shown as a patient, and the save says so", () => {
  const answer = windowOf({}, { PatStatus: "Deleted" });
  const editing = editingOf({ LName: "Model" }, { answer, isNew: true });
  expect(editing.now.PatStatus).toBe("Patient");
  expect(sent(editing)).toMatchObject({ Patient: { LName: "Model" }, IsNew: true });
});

test("a time is read with and without its half of the day, and midnight is the time of a day alone", () => {
  const read = (text: string) => readDayTime(text, today).value ?? readDayTime(text, today).fault;
  expect(read("03/09/2027 2:05 PM")).toBe("2027-03-09T14:05:00");
  expect(read("03/09/2027 12:00 AM")).toBe("2027-03-09T00:00:00");
  expect(read("03/09/2027 12:30 pm")).toBe("2027-03-09T12:30:00");
  expect(read("03/09/2027 14:05")).toBe("2027-03-09T14:05:00");
  expect(read("03/09/2027")).toBe("2027-03-09T00:00:00");
  expect(readDayTime(" ", today)).toEqual({ value: null, fault: null });
  for (const wrong of ["03/09/2027 25:00", "03/09/2027 2:75 PM", "03/09/2027 13:00 PM", "someday", "2:05 PM"])
    expect(readDayTime(wrong, today).fault).not.toBeNull();
  expect(showDayTime("2027-03-09T00:00:00")).toBe("03/09/2027 12:00 AM");
});

test("a time goes with the offset that the practice's clocks have on that day, wherever the browser is", () => {
  const send = (text: string) => sentDayTime(text, "2027-12-01", inPortland);
  expect(send("03/09/2027 2:05 PM")).toBe("2027-03-09T14:05:00-08:00");
  // The clocks go forward in the night to this day at two, and back on the other one.
  expect([send("03/14/2027"), send("03/14/2027 1:59 AM"), send("03/14/2027 3:00 AM")]).toEqual([
    "2027-03-14T00:00:00-08:00",
    "2027-03-14T01:59:00-08:00",
    "2027-03-14T03:00:00-07:00",
  ]);
  expect([send("11/07/2027"), send("11/07/2027 5:00 PM")]).toEqual([
    "2027-11-07T00:00:00-07:00",
    "2027-11-07T17:00:00-08:00",
  ]);
  expect([send(""), send("someday")]).toEqual([null, null]);
});

test("a stored time is shown as the day and time of the practice, untouched it isn't sent, and taken away it is null", () => {
  // Late in the evening: in UTC, and for a browser further east, it is another day by then.
  const answer = windowOf(
    { EhrPatient: { DischargeDate: "2027-03-08T00:00:00-08:00" } },
    { DateTimeDeceased: "2027-03-08T23:30:00-08:00" },
  );
  const untouched = editingOf({ FName: "Ann" }, { answer });
  expect(untouched.now).toMatchObject({ DischargeDate: "03/08/2027", DateTimeDeceased: "03/08/2027 11:30 PM" });
  expect(sent(untouched)).toEqual({ Patient: { FName: "Ann" }, SameForFamily: {} });
  expect(sent(editingOf({ DischargeDate: "", DateTimeDeceased: "" }, { answer }))).toEqual({
    Patient: { DateTimeDeceased: null },
    EhrPatient: { DischargeDate: null },
    SameForFamily: {},
  });
  expect(sent(editingOf({ DateTimeDeceased: "03/08/2027 11:31 PM" }, { answer }))).toMatchObject({
    Patient: { DateTimeDeceased: "2027-03-08T23:31:00-08:00" },
  });
});

test("a telephone number gets its form while it is typed, in America and Canada only", () => {
  let text = "";
  for (const sign of "5035550101") text = phoneTyped(text + sign);
  expect(text).toBe("(503)555-0101");
  expect(phoneTyped("5035550101")).toBe("(503)555-0101");
  expect(phoneTyped("+44 20 7946")).toBe("+44 20 7946");
  expect(typed("HmPhone", "5", "GB")).toBe("5");
  expect(typed("LName", "s", "US")).toBe("S");
  expect(typed("State", "or", "US")).toBe("OR");
  expect(typed("AddrNote", "s", "US")).toBe("s");
});

test("a ZIP code fills the town only when it is empty, and asks when there are several or none", () => {
  const row = (City: string, IsFrequent = true) => ({
    ZipCodeNum: 1,
    ZipCodeDigits: "97301",
    City,
    State: "OR",
    IsFrequent,
  });
  const empty = { Zip: "97301", City: "", State: "" };
  expect(leaveZip(empty, [row("Salem")])).toEqual({ kind: "fill", row: row("Salem") });
  expect(leaveZip(empty, [row("Salem"), row("Keizer")]).kind).toBe("choose");
  expect(leaveZip(empty, []).kind).toBe("new");
  expect(leaveZip({ ...empty, City: "Salem" }, []).kind).toBe("nothing");
  expect(leaveZip({ ...empty, Zip: "973" }, []).kind).toBe("nothing");
  expect(townOf(row("Salem"))).toEqual({ Zip: "97301", City: "Salem", State: "OR" });
  expect(zipChoices("", [row("Salem"), row("Keizer", false)])).toHaveLength(1);
});

test("nine digits get their dashes when one leaves the field, and another number is told", () => {
  expect(leaveSsn("900000002", "", "US")).toEqual({ text: "900-00-0002" });
  expect(leaveSsn("90000", "", "US")).toEqual({ text: "90000", fault: "Patient's Social Security Number is invalid." });
  expect(leaveSsn("xxx-xx-0001", "xxx-xx-0001", "US")).toEqual({ text: "xxx-xx-0001" });
  expect(leaveSsn("90000", "", "CA").fault).toBeUndefined();
});

test("a text that can't be stored whole is told before anything else", () => {
  expect(textOf(editingOf({ Title: "x".repeat(16), Birthdate: "never" }))).toBe(
    '"Title (Mr., Ms.)" is too long to save: it can have 15 characters and has 16. Please shorten it.',
  );
});

test("declined and other stand alone among the races; text OK can be taken back", () => {
  const code = (text: string) => shortRaces.find((one) => one.text === text)?.code ?? "";
  const both = toggleRace(toggleRace([], code("Asian")), code("White"));
  expect(both).toEqual([code("Asian"), code("White")]);
  expect(toggleRace(both, code("DeclinedToSpecify"))).toEqual([code("DeclinedToSpecify")]);
  expect(toggleRace([code("DeclinedToSpecify")], code("White"))).toEqual([code("White")]);
  expect(toggleRace(both, code("White"))).toEqual([code("Asian")]);
  expect(textOk("Yes", "Yes")).toBe("Unknown");
  expect(textOk("No", "Yes")).toBe("Yes");
});

test("the long list of races refuses what can't be together, once somebody has changed it", () => {
  const lists = editLists({ prefs: { EasyHidePublicHealth: "0" } });
  const answer = windowOf({
    Races: [declinedRace, "2106-3"],
    RaceNames: [{ CdcrecCode: "2137-8", Description: "Spaniard", HeirarchicalCode: "E1.01" }],
  });
  const races = (Races: readonly string[]) => textOf(editingOf({ Races }, { lists, answer }));
  expect(races(["1002-5", "2106-3", "2137-8"])).toBe("save");
  expect(races([declinedRace, "2137-8"])).toBe("save");
  expect(races([declinedRace, "1002-5"])).toBe("Cannot select 'DECLINED TO SPECIFY' and any other race.");
  expect(races(["ASKU-ETHNICITY", "2137-8"])).toBe("Cannot select 'DECLINED TO SPECIFY' and any other ethnicity.");
  expect(races(["2186-5", "2137-8"])).toBe(
    "Cannot select 'NOT HISPANIC OR LATINO' and a Hispanic or Latino ethnicity.",
  );
  // What was stored so holds up nothing else.
  expect(textOf(editingOf({ Title: "Dr." }, { lists, answer }))).toBe("save");
});

test("the age is that of today or of the day of death, with months for a child", () => {
  const text = (now: Partial<Draft>, answer = windowOf()) => ageText({ ...editingOf(now, { answer }), answer });
  expect(text({ Birthdate: "05/02/1980" })).toBe("46");
  expect(text({ Birthdate: "05/02/1980", DateTimeDeceased: "05/02/2001 1:00 PM" })).toBe("21");
  expect(text({ Birthdate: "03/11/2020" })).toBe("6y 11m");
  expect(text({ Birthdate: "12/10/2026" })).toBe("0y 3m");
  expect(text({ Birthdate: "" })).toBe("");
  expect(text({ Birthdate: "01/01/1900" })).toBe("");
});

// ---- Required fields ----

const requiredLists = (
  FieldName: string,
  conditions: readonly {
    ConditionType: string;
    Operator: string;
    ConditionValue: string;
    ConditionRelationship?: string;
  }[] = [],
  more: Parameters<typeof editLists>[0] = {},
) =>
  editLists({
    ...more,
    RequiredFields: [{ RequiredFieldNum: 1, FieldType: "PatientInfo", FieldName: FieldName as "Address" }],
    RequiredFieldConditions: conditions.map(
      (one) => ({ RequiredFieldNum: 1, ConditionRelationship: "None", ...one }) as never,
    ),
  });
const missingOf = (
  lists: ReturnType<typeof editLists>,
  changes: Parameters<typeof editingOf>[0] = {},
  answer = windowOf(),
) => {
  const { now, about } = editingOf(changes, { lists, answer });
  return requiredFields(now, about, lists).map((one) => one.missing ?? "there");
};

test("a required field has an asterisk, and says what is missing", () => {
  expect(missingOf(requiredLists("Email"))).toEqual([]);
  expect(missingOf(requiredLists("EmailAddress"))).toEqual(["Text box cannot be blank."]);
  expect(missingOf(requiredLists("EmailAddress"), { Email: "anna@example.com" })).toEqual(["there"]);
  expect(missingOf(requiredLists("Gender"), { Gender: "Unknown" })).toEqual(["Gender cannot be 'Unknown'."]);
  expect(missingOf(requiredLists("ReferredFrom"))).toEqual(["Text box cannot be blank."]);
});

test("what the practice doesn't show isn't required", () => {
  expect(missingOf(requiredLists("Ward"))).toEqual([]);
  expect(missingOf(requiredLists("Ward", [], { prefs: { EasyHideHospitals: "0" } }))).toHaveLength(1);
  expect(missingOf(requiredLists("Race"))).toEqual([]);
  expect(missingOf(requiredLists("Clinic"))).toEqual([]);
  expect(missingOf(requiredLists("PrimaryProvider"), { PriProv: 0 })).toEqual([]);
});

test("a race is no ethnicity, and the other way round", () => {
  const prefs = { EasyHidePublicHealth: "0" };
  const answer = windowOf({
    RaceNames: [{ CdcrecCode: "2137-8", Description: "Spaniard", HeirarchicalCode: "E1.01" }],
  });
  const race = requiredLists("Race", [], { prefs });
  const ethnicity = requiredLists("Ethnicity", [], { prefs });
  expect(missingOf(race, { Races: ["2137-8"] }, answer)).toEqual(["Race is required"]);
  expect(missingOf(ethnicity, { Races: ["2137-8"] }, answer)).toEqual(["there"]);
  expect(missingOf(race, { Races: ["2106-3"] }, answer)).toEqual(["there"]);
  expect(missingOf(ethnicity, { Races: ["2106-3"] }, answer)).toHaveLength(1);
});

test("a birth date that may not be seen isn't missing, and its age counts", () => {
  const answer = windowOf({}, { Birthdate: null });
  expect(isBirthdateHidden(answer)).toBe(true);
  expect(missingOf(requiredLists("Birthdate"), {}, answer)).toEqual(["there"]);
  const grown = [{ ConditionType: "Birthdate", Operator: "GreaterThanOrEqual", ConditionValue: "18" }];
  expect(missingOf(requiredLists("EmailAddress", grown), {}, answer)).toHaveLength(1);
  const { before } = keepShown(draftOf(answer, editLists()), draftOf(answer, editLists()), { Birthdate: "05/02/1980" });
  expect(aboutOf(answer, before, today).isBirthdateHidden).toBe(false);
});

test("conditions: one of a kind is enough for 'is', every kind has to hold, and an age can be between two", () => {
  const is = (ConditionType: string, ConditionValue: string, Operator = "Equals") => ({
    ConditionType,
    Operator,
    ConditionValue,
  });
  const asked = (conditions: Parameters<typeof requiredLists>[1], changes: Parameters<typeof editingOf>[0] = {}) =>
    missingOf(requiredLists("EmailAddress", conditions), changes).length > 0;
  expect(asked([is("Gender", "Male"), is("Gender", "Female")])).toBe(true);
  expect(asked([is("Gender", "Male"), is("Position", "Married")])).toBe(false);
  expect(asked([is("Gender", "Male", "NotEquals"), is("Gender", "Female", "NotEquals")])).toBe(false);
  expect(asked([is("Language", "None")])).toBe(true);
  const between = [
    is("Birthdate", "13", "GreaterThan"),
    { ...is("Birthdate", "19", "LessThan"), ConditionRelationship: "And" },
  ];
  expect(asked(between, { Birthdate: "03/10/2010" })).toBe(true);
  expect(asked(between)).toBe(false);
  const outside = [
    is("Birthdate", "13", "LessThan"),
    { ...is("Birthdate", "19", "GreaterThan"), ConditionRelationship: "Or" },
  ];
  expect(asked(outside)).toBe(true);
  expect(asked(outside, { Birthdate: "03/10/2010" })).toBe(false);
  expect(ageOn("2000-03-11", today)).toBe(26);
  expect(ageOn("2000-03-10", today)).toBe(27);
});

test("a date condition compares the day", () => {
  const condition = [{ ConditionType: "AdmitDate", Operator: "Equals", ConditionValue: "03/09/2027" }];
  const lists = requiredLists("Ward", condition, { prefs: { EasyHideHospitals: "0" } });
  expect(missingOf(lists, { AdmitDate: "03/09/2027" })).toHaveLength(1);
  expect(missingOf(lists, { AdmitDate: "03/08/2027" })).toEqual([]);
});

test("a state that isn't in the list is wrong, and a Medicaid ID has the length of its state", () => {
  const StateAbbrs = [{ StateAbbrNum: 1, Abbr: "OR", Description: "Oregon", MedicaidIDLength: 8 }];
  expect(missingOf(requiredLists("State", [], { StateAbbrs }), { State: "XX" })).toContain(
    "Invalid state abbreviation",
  );
  expect(missingOf(requiredLists("State", [], { StateAbbrs }), { State: "or" })).toEqual(["there"]);
  expect(
    missingOf(requiredLists("MedicaidState", [], { StateAbbrs }), { MedicaidState: "OR", MedicaidID: "123" }),
  ).toContain("Medicaid ID length must be 8 digits for the state of OR.");
});

// ---- The steps before the save ----

test("nothing is wrong with a patient as they were read", () => {
  expect(step(editingOf())).toEqual({ kind: "save" });
});

test("what was typed is checked in the order of the window", () => {
  expect(textOf(editingOf({ Birthdate: "13/45/1980", PriProv: 0 }))).toBe(
    "Patient's Birthdate is not a valid or allowed date.",
  );
  expect(textOf(editingOf({ DateFirstVisit: "never" }))).toBe("Please fix data entry errors first.");
  expect(textOf(editingOf({ DateTimeDeceased: "03/09/2027 99:00" }))).toBe("Date time deceased is invalid.");
  expect(textOf(editingOf({ AskToArriveEarly: "soon" }))).toBe("Ask To Arrive Early invalid.");
  expect(textOf(editingOf({ PriProv: 0, LName: "" }))).toBe("Primary provider must be set.");
  expect(textOf(editingOf({ LName: "" }))).toBe("Last Name must be entered.");
});

test("a date of the hospital is checked only where the practice shows it", () => {
  expect(step(editingOf({ AdmitDate: "never" })).kind).toBe("save");
  const lists = editLists({ prefs: { EasyHideHospitals: "0" } });
  expect(textOf(editingOf({ AdmitDate: "never" }, { lists }))).toBe("Please fix data entry errors first.");
});

test("a masked number is never saved, another odd one only after a question, and only in America", () => {
  expect(textOf(editingOf({ SSN: "xxx-xx-0002" }))).toBe(
    "Please enter the whole number.  A masked one cannot be saved.",
  );
  expect(textOf(editingOf({ SSN: "***-**-0002" }))).toBe(
    "Please enter the whole number.  A masked one cannot be saved.",
  );
  expect(textOf(editingOf({ SSN: "90000" }))).toBe("SSN not valid. Continue anyway?");
  expect(step(editingOf({ SSN: "90000" }), { isSsnOk: true }).kind).toBe("save");
  expect(step(editingOf({ SSN: "900-00-0002" })).kind).toBe("save");
  expect(step(editingOf({ SSN: "" })).kind).toBe("save");
  const lists = editLists({ prefs: { LanguageAndRegion: "en-CA" } });
  expect(step(editingOf({ SSN: "90000" }, { lists })).kind).toBe("save");
  // What was read masked and not touched is no change.
  expect(step(editingOf({}, { answer: windowOf({}, { SSN: "xxx-xx-0001" }) })).kind).toBe("save");
});

test("missing required fields are a question, and come before the address and the data", () => {
  const lists = requiredLists("EmailAddress");
  expect(step(editingOf({ LName: "" }, { lists }))).toMatchObject({ kind: "ask", answer: "isMissingOk" });
  expect(textOf(editingOf({ LName: "" }, { lists }), { isMissingOk: true })).toBe("Last Name must be entered.");
});

test("county, site and what was added by hand have to be there", () => {
  const lists = editLists({ Counties: [{ CountyName: "Marion" }], Sites: [{ SiteNum: 4, Description: "Main" }] });
  expect(textOf(editingOf({ County: "Nowhere" }, { lists }))).toMatch(/^County name invalid/);
  expect(step(editingOf({ County: "marion" }, { lists })).kind).toBe("save");
  expect(textOf(editingOf({ Site: "Nowhere" }, { lists }))).toBe("Invalid Site description.");
  expect(sent(editingOf({ Site: "main" }, { lists })).Patient).toEqual({ SiteNum: 4 });
  expect(textOf(editingOf({ SexualOrientation: "OTH" }))).toBe("Sexual orientation must be specified.");
  expect(textOf(editingOf({ GenderIdentity: "OTH", GenderIdentityNote: " " }))).toBe(
    "Gender identity must be specified.",
  );
});

test("a new patient needs a clinic where the practice says so", () => {
  const lists = editLists({ prefs: { EasyNoClinics: "0" } });
  expect(textOf(editingOf({}, { lists, isNew: true }))).toMatch(/'Unassigned' clinic\. Please select a clinic\.$/);
  expect(step(editingOf({}, { lists })).kind).toBe("save");
  const allowed = editLists({ prefs: { EasyNoClinics: "0", ClinicAllowPatientsAtHeadquarters: "1" } });
  expect(step(editingOf({}, { lists: allowed, isNew: true })).kind).toBe("save");
});

// ---- The address ----

const withPostal = (more: Parameters<typeof editLists>[0] = {}) =>
  editLists({
    ...more,
    prefs: { AddressVerifyWithUSPS: "1", ...more.prefs },
    Programs: [{ ProgName: "USPSAddresses", Enabled: true }],
    StateAbbrs: [{ Abbr: "OR", Description: "Oregon" }],
  });
const typedAddress = { Address: "1 New St", Address2: "", City: "Salem", State: "OR", Zip: "97301" };

test("the address is checked when it is new or changed, in America, where the practice has it on", () => {
  const lists = withPostal();
  const isChecked = (changes: Parameters<typeof editingOf>[0], with_ = lists, isNew = false) => {
    const { before, now } = editingOf(changes, { lists: with_ });
    return isToCheck(before, now, isNew, with_);
  };
  expect(isChecked({ Address: "1 New St" })).toBe(true);
  expect(isChecked({})).toBe(false);
  expect(isChecked({ State: "or" })).toBe(false);
  expect(isChecked({}, lists, true)).toBe(true);
  expect(isChecked({ Address: "1 New St", Country: "Canada" })).toBe(false);
  expect(isChecked({ Address: "", City: "", State: "", Zip: "" })).toBe(false);
  expect(isChecked({ Address: "1 New St" }, editLists())).toBe(false);
  expect(isChecked({ Address: "1 New St" }, withPostal({ prefs: { LanguageAndRegion: "en-GB" } }))).toBe(false);
});

test("a state by its name is sent as its two letters; without state or street it is a question", () => {
  const lists = withPostal();
  expect(prepare({ ...typedAddress, State: "OREGON" }, lists)).toEqual({ send: typedAddress });
  expect(prepare({ ...typedAddress, State: "NOWHERE" }, lists)).toEqual({
    ask: "State could not be matched to a two letter abbreviation. Import anyways?",
  });
  expect(prepare({ ...typedAddress, Address: "" }, lists)).toHaveProperty("ask");
});

test("what the postal service says is an offer or a question, and never a stop", () => {
  const answer = { Result: "Found", Address: typedAddress, Confirmation: "UnitMissing", Message: null } as const;
  expect(checked(answer)).toMatchObject({
    kind: "compare",
    note: expect.stringContaining("apartment/suite number is missing"),
  });
  expect(checked({ Result: "NotFound", Address: null, Confirmation: null, Message: "No such street." })).toEqual({
    kind: "ask",
    text: "Failed to verify address with USPS.\nNo such street.\n(Verification can be turned off in Preferences, Family, General). Save Anyway?",
  });
  expect(notChecked(refused("address_check_off").error)).toEqual({ kind: "off" });
  expect(notChecked(refused("address_check_busy").error)).toMatchObject({
    text: expect.stringContaining("over the limit"),
  });
  expect(notChecked(new TypeError("away"))).toMatchObject({ text: expect.stringContaining("Could not reach USPS") });
});

// ---- Relationships ----

test("default relationships: each child with the eldest woman and man, both ways", () => {
  const answer = windowOf();
  expect(defaultRelationships(answer, "Married")).toEqual({
    guardians: [
      { PatNumChild: 912, PatNumGuardian: 913, Relationship: "Child", IsGuardian: false },
      { PatNumChild: 913, PatNumGuardian: 912, Relationship: "Mother", IsGuardian: true },
    ],
  });
  // The position that is chosen now counts, not the stored one.
  expect(defaultRelationships(answer, "Child")).toEqual({
    fault: "No adults found.\nFamily relationships will not be changed.",
  });
  const members = (Gender: "Unknown" | "Female", Position: "Child" | "Single") => ({
    ...answer,
    Family: {
      ...answer.Family,
      Members: answer.Family.Members.map((one) => (one.PatNum === 912 ? { ...one, Gender } : { ...one, Position })),
    },
  });
  expect(defaultRelationships(members("Female", "Single"), "Married")).toHaveProperty(
    "fault",
    expect.stringMatching(/^No children/),
  );
  expect(defaultRelationships(members("Unknown", "Child"), "Married")).toHaveProperty(
    "fault",
    expect.stringMatching(/^No male or/),
  );
});

test("a new relationship wants a person and a kind, and a child's is a guardian", () => {
  const fresh = newRelationship(913, "Child");
  expect(fresh).toMatchObject({ Relationship: "Father", IsGuardian: true });
  expect(newRelationship(912, "Married").IsGuardian).toBe(false);
  expect(checkRelationship(fresh)).toBe("Please select a family member.");
  expect(checkRelationship({ ...fresh, PatNumGuardian: 912, Relationship: "None" })).toBe(
    "Please select a relationship.",
  );
  expect(checkRelationship({ ...fresh, PatNumGuardian: 912 })).toBeUndefined();
  expect(ofPatient([fresh], 912)).toEqual([]);
});

// ---- What is sent ----

test("only what differs is sent, and the boxes as they are ticked", () => {
  expect(sent(editingOf())).toEqual({ SameForFamily: {} });
  const editing = editingOf({
    LName: "Model",
    State: " OR ",
    SecProv: 5,
    BillingType: 0,
    Birthdate: "05/03/1980",
    SSN: "900-00-0002",
    AskToArriveEarly: "10",
    DateTimeDeceased: "03/09/2027 2:05 PM",
    TxtMsgOk: "No",
    Same: { Address: true, Phones: false },
  });
  expect(sent(editing)).toEqual({
    Patient: {
      LName: "Model",
      State: "OR",
      SecProv: 5,
      BillingType: null,
      Birthdate: "1980-05-03",
      SSN: "900000002",
      AskToArriveEarly: 10,
      DateTimeDeceased: "2027-03-09T14:05:00-08:00",
      TxtMsgOk: "No",
    },
    SameForFamily: { Address: true, Phones: false },
  });
});

test("the other parts go by themselves: note, public health, lists, opt-outs", () => {
  const Guardians = [{ PatNumChild: 913, PatNumGuardian: 912, Relationship: "Mother", IsGuardian: true }] as const;
  const editing = editingOf({
    ICEName: "Carla Model",
    EmployerName: "Invented Ltd.",
    MedicaidState: "OR",
    DischargeDate: "03/09/2027",
    Races: ["2106-3"],
    Guardians: [...Guardians],
    IsApptScheduleRestricted: true,
    SpecialtyDefNum: 7,
    IsOutOfTexts: true,
  });
  expect(sent(editing)).toEqual({
    Note: { ICEName: "Carla Model" },
    EmployerName: "Invented Ltd.",
    EhrPatient: { MedicaidState: "OR", DischargeDate: "2027-03-09T00:00:00-08:00" },
    Races: ["2106-3"],
    Guardians,
    IsApptScheduleRestricted: true,
    SpecialtyDefNum: 7,
    CommOptOuts: { Text: ["All"] },
    SameForFamily: {},
  });
});

test("a number or a birth date that was only looked at isn't sent", () => {
  const answer = windowOf({}, { SSN: "xxx-xx-0001", Birthdate: null });
  const { before, now, lists } = editingOf({ FName: "Ann" }, { answer });
  const shown = keepShown(before, now, { SSN: "900-00-0001", Birthdate: "05/02/1980" });
  expect(saveOf(shown.before, shown.now, { lists, today, timeAt: inPortland, isNew: false })).toEqual({
    Patient: { FName: "Ann" },
    SameForFamily: {},
  });
});

// ---- Sections and locks ----

const may = (...names: string[]) => {
  const granted = names.map((PermType) => ({ PermType })) as Parameters<typeof missingIn>[0];
  return (permission: Parameters<typeof missingIn>[1]) => missingIn(granted, permission);
};

test("sections and fields that the practice has hidden aren't there", () => {
  const names = (lists: ReturnType<typeof editLists>, answer = windowOf()) => Object.keys(sectionsOf(answer, lists));
  expect(names(editLists())).toEqual([
    "Name",
    "Address and phone",
    "Billing and providers",
    "Relationships",
    "Emergency",
    "Other",
  ]);
  expect(names(editLists({ prefs: { EasyHidePublicHealth: "0", EasyHideHospitals: "0" } }))).toHaveLength(8);
  const fields = (prefs: Record<string, string>, answer = windowOf()) =>
    Object.values(sectionsOf(answer, editLists({ prefs }))).flatMap((all) => all.map((one) => one.field));
  expect(fields({})).not.toContain("ClinicNum");
  expect(fields({ EasyNoClinics: "0" })).toContain("ClinicNum");
  const head = windowOf({}, { SuperFamily: 912 });
  expect(fields({ ShowFeatureSuperfamilies: "1" }, head)).toContain("HasSuperBilling");
  expect(fields({ ShowFeatureSuperfamilies: "1" })).not.toContain("HasSuperBilling");
});

test("a locked field names its permission; a patient without a provider may be given one", () => {
  const before = draftOf(windowOf(), editLists());
  const locks = locksOf(windowOf(), before, editLists(), may("PatientEdit"));
  expect(Object.keys(locks).sort()).toEqual([
    "BillingType",
    "HasSuperBilling",
    "IsApptScheduleRestricted",
    "PriProv",
    "SharesHistory",
  ]);
  expect(locks.PriProv?.needs).toBe(missingIn([], "PatPriProvEdit").needs);
  expect(locksOf(windowOf({}, { PriProv: null }), before, editLists(), may())).not.toHaveProperty("PriProv");
});

test("a masked number waits for View, or names the permission", () => {
  const answer = windowOf({}, { SSN: "xxx-xx-0001", Birthdate: null });
  const before = draftOf(answer, editLists());
  const all = ["RxCreate", "PatientBillingEdit", "PatientApptRestrict", "PatPriProvEdit"];
  expect(locksOf(answer, before, editLists(), may(...all, "PatientSSNView", "PatientDOBView"))).toEqual({
    SSN: { why: "Use View first." },
    Birthdate: { why: "Use View first." },
  });
  expect(locksOf(answer, before, editLists(), may(...all)).SSN?.needs).toBe(missingIn([], "PatientSSNView").needs);
  const { before: shown } = keepShown(before, before, { SSN: "900-00-0001", Birthdate: "05/02/1980" });
  expect(locksOf(answer, shown, editLists(), may(...all))).toEqual({});
});

test("an archived patient, and patients who come from another program, can't be saved", () => {
  const archived = windowOf({}, { PatStatus: "Archived" });
  const { needs } = missingIn([], "ArchivedPatientEdit");
  expect(saveLock(archived, editLists(), may("PatientEdit")).needs).toBe(needs);
  expect(referredFromLock(archived, may("RefAttachAdd")).needs).toBe(needs);
  expect(saveLock(windowOf(), editLists(), may())).toEqual({});
  const HL7Defs = [{ IsEnabled: true, InternalType: "HL7v2_6", ShowDemographics: "Show" }] as const;
  expect(saveLock(windowOf(), editLists({ HL7Defs: HL7Defs as never }), may()).why).toMatch(/other program/);
});

test("the box for billing and providers is locked when it would change another member's provider", () => {
  const { now } = editingOf({ PriProv: 5 });
  expect(billingSameLock(windowOf(), now, editLists(), may()).needs).toBe(missingIn([], "PatPriProvEdit").needs);
  expect(billingSameLock(windowOf(), editingOf().now, editLists(), may())).toEqual({});
});

test("where the other program has the families, the fee schedule is chosen only if eClinicalWorks is set up so", () => {
  const before = draftOf(windowOf(), editLists());
  const works = (...more: object[]) =>
    editLists({
      Programs: [{ ProgramNum: 4, ProgName: "eClinicalWorks", Enabled: true }],
      ProgramProperties: [{ ProgramNum: 4, PropertyDesc: "eClinicalWorksMode", PropertyValue: "0" }, ...more],
    } as never);
  const fees = (PropertyValue: string) => ({ ProgramNum: 4, PropertyDesc: "FeeSchedulesSetManually", PropertyValue });
  const why = "Patients come from the other program.";
  for (const lists of [works(), works(fees("0"))]) {
    expect(locksOf(windowOf(), before, lists, may()).FeeSched).toEqual({ why });
    // Nor does it go to another member by the box that copies it.
    expect(billingSameLock(windowOf(), { ...before, FeeSched: 77 }, lists, may())).toEqual({ why });
  }
  for (const lists of [works(fees("1")), editLists()])
    expect(locksOf(windowOf(), before, lists, may())).not.toHaveProperty("FeeSched");
});

test("another clinic offers its usual billing type", () => {
  const lists = editLists({
    ClinicPrefs: [{ ClinicNum: 2, PrefName: "PracticeDefaultBillType", ValueString: "41" }],
    Defs: [
      { DefNum: 40, ItemName: "Standard" },
      { DefNum: 41, ItemName: "Invented" },
    ],
  });
  const offer = clinicBillingType(editingOf({ ClinicNum: 2 }, { lists }).now, lists);
  expect(offer).toMatchObject({ BillingType: 41, text: expect.stringMatching(/from Standard to Invented\?$/) });
  expect(clinicBillingType(editingOf({ ClinicNum: 1 }, { lists }).now, lists)).toBeUndefined();
});

// ---- The save itself ----

const opened = { PatNum: 912, etag: '"1"', today, timeAt: inPortland, worksIn: 1 };
const saved = { ok: true, etag: '"2"', data: windowOf() } as const;

/** Tools that write down what was asked and sent; every question gets the next answer. */
function toolsOf(replies: readonly boolean[], more: Partial<Tools> = {}) {
  const seen: unknown[] = [];
  const left = [...replies];
  const tools: Tools = {
    ask: async ({ title, text }) => {
      seen.push(title ?? text);
      return left.shift() ?? false;
    },
    compare: async () => "Yes",
    checkAddress: async () => ({ ok: false, error: new TypeError("away") }),
    nameOf: (PatNum) => `Sample ${PatNum}`,
    own: async () => [],
    save: async (body) => {
      seen.push(body);
      return saved;
    },
    deleteAppointments: async ({ Body }) => {
      seen.push(Body);
      return { ok: true, etag: null, data: { AptNums: Body.AptNums, ProcNumsCompleted: [] } };
    },
    share: async ({ ClinicNum }) => {
      seen.push(ClinicNum);
      return { ok: true, etag: null, data: undefined };
    },
    billingTypeSet: async () => {
      seen.push("billing type set");
    },
    ...more,
  };
  return { tools, seen };
}
/** Refuses with these, one after the other, then saves. */
function refusing(seen: () => unknown[], ...errors: ReturnType<typeof refused>[]): Tools["save"] {
  const left = [...errors];
  return async (body) => {
    seen().push(body);
    return left.shift() ?? saved;
  };
}

test("Cancel at a question saves nothing", async () => {
  const { tools, seen } = toolsOf([false]);
  const outcome = await runSave(editingOf({ SSN: "90000" }), opened, tools);
  expect(outcome.kind).toBe("stays");
  expect(seen).toEqual(["SSN not valid. Continue anyway?"]);
});

test("another billing type starts what the practice has set for it, once the patient is saved", async () => {
  const { tools, seen } = toolsOf([]);
  expect((await runSave(editingOf({ BillingType: 41 }), opened, tools)).kind).toBe("saved");
  expect(seen).toEqual([expect.objectContaining({ Patient: { BillingType: 41 } }), "billing type set"]);
});

test("saving in spite of missing fields says so to the API", async () => {
  const { tools, seen } = toolsOf([true]);
  const outcome = await runSave(editingOf({ FName: "Ann" }, { lists: requiredLists("EmailAddress") }), opened, tools);
  expect(outcome).toMatchObject({ kind: "saved", etag: '"2"', notes: [] });
  expect(seen.at(-1)).toMatchObject({ Patient: { FName: "Ann" }, SavedWithRequiredFieldsMissing: true });
});

test("the recommended address is taken with Yes, the typed one stays with No, and closing goes back", async () => {
  const lists = withPostal();
  const run = async (choice: "Yes" | "No" | "back") => {
    const { tools, seen } = toolsOf([], {
      compare: async () => choice,
      checkAddress: async () => ({
        ok: true,
        etag: null,
        data: {
          Result: "Found",
          Address: { ...typedAddress, Address: "1 NEW ST" },
          Confirmation: "Confirmed",
          Message: null,
        },
      }),
    });
    const outcome = await runSave(editingOf({ Address: "1 New St" }, { lists }), opened, tools);
    return { outcome, body: seen[0] };
  };
  expect((await run("Yes")).body).toMatchObject({ Patient: { Address: "1 NEW ST" } });
  expect((await run("No")).body).toMatchObject({ Patient: { Address: "1 New St" } });
  const { outcome, body } = await run("back");
  expect([outcome.kind, body]).toEqual(["stays", undefined]);
});

test("a deceased patient's appointments are deleted after the save, once somebody agreed", async () => {
  const Appointments = Array.from({ length: 11 }, () => ({ AptDateTime: "2027-04-01T09:00:00" }));
  const problem = refused("future_appointments", { AptNums: [31, 32], Appointments });
  const question = refusalOf(problem.error);
  expect(question).toMatchObject({
    title: "Delete future appointments?",
    text: expect.stringContaining("04/01/2027 9:00 AM(...)"),
  });
  const { tools, seen } = toolsOf([true]);
  tools.save = refusing(() => seen, problem);
  const outcome = await runSave(editingOf({ PatStatus: "Deceased" }), opened, tools);
  expect(outcome.kind).toBe("saved");
  expect(seen.slice(1)).toEqual([
    "Delete future appointments?",
    { Patient: { PatStatus: "Deceased" }, SameForFamily: {}, DeleteFutureAppointments: true },
    appointmentsGone([31, 32]).Body,
  ]);
  const no = toolsOf([false]);
  no.tools.save = refusing(() => no.seen, problem);
  expect((await runSave(editingOf({ PatStatus: "Deceased" }), opened, no.tools)).kind).toBe("stays");
  expect(no.seen).toHaveLength(2);
});

test("appointments that could not be deleted are told, and the patient is saved", async () => {
  const { tools, seen } = toolsOf([true], { deleteAppointments: async () => refused("busy") });
  tools.save = refusing(() => seen, refused("future_appointments", { AptNums: [31], Appointments: [] }));
  const outcome = await runSave(editingOf({ PatStatus: "Deceased" }), opened, tools);
  expect(outcome).toMatchObject({ kind: "saved", notes: [expect.stringContaining("were not deleted")] });
});

test("two questions of the API come one after the other, and the second save has both answers", async () => {
  const { tools, seen } = toolsOf([true, true]);
  tools.save = refusing(() => seen, refused("duplicate_patient"), refused("future_appointments", { AptNums: [31] }));
  await runSave(editingOf({ FName: "Ann" }), opened, tools);
  expect(seen.filter((one) => typeof one === "object").at(-2)).toMatchObject({
    DuplicateOk: true,
    DeleteFutureAppointments: true,
  });
});

test("the same question twice ends the save instead of asking for ever", async () => {
  const { tools, seen } = toolsOf([true, true, true]);
  tools.save = refusing(() => seen, refused("duplicate_patient"), refused("duplicate_patient"));
  expect((await runSave(editingOf({ FName: "Ann" }), opened, tools)).kind).toBe("stays");
});

test("a chart number that is taken says whose it is", () => {
  const { error } = refused("chart_number_taken", { references: [{ name: "Model, Ben" }] });
  expect(refusalOf(error)).toMatchObject({ kind: "say", text: "This chart number is already in use by: Model, Ben" });
});

test("consent is shared after the save, and a failure is told", async () => {
  const { tools, seen } = toolsOf([]);
  const lists = editLists({ prefs: { EasyNoClinics: "0" } });
  expect(await runSave(editingOf({ SharesHistory: true, ClinicNum: 2 }, { lists }), opened, tools)).toHaveProperty(
    "notes",
    [],
  );
  expect(seen).toEqual([
    { Patient: { ClinicNum: 2 }, SameForFamily: {} },
    2,
    { Note: { Consent: ["ShareMedicationHistoryErx"] } },
  ]);
  const failing = { ...tools, share: async () => refused("busy") };
  const outcome = await runSave(editingOf({ SharesHistory: true }), opened, failing);
  expect(outcome).toMatchObject({
    kind: "saved",
    notes: [expect.stringMatching(/^The patient is saved, but the consent did not reach the prescribing service\. ./)],
  });
  const errors = [
    { field: "Birthdate", code: "required", message: "The patient's birthdate is missing." },
    { field: "HmPhone", code: "required" },
  ];
  const incomplete = { ...tools, share: async () => refused("erx_incomplete", { errors }, 422) };
  expect(await runSave(editingOf({ SharesHistory: true }), opened, incomplete)).toHaveProperty("notes", [
    "The patient is saved. The prescribing service needs more for the consent: The patient's birthdate is missing; HmPhone.",
  ]);
});

test("after texts were turned off one reads only what went wrong", () => {
  expect(optOutNote({ State: "Sent", Reason: null, TextNum: 1 })).toBeUndefined();
  expect(optOutNote({ State: "NotDue", Reason: "NoNumber", TextNum: null })).toBeUndefined();
  expect(optOutNote({ State: "NotSent", Reason: "QuietHours", TextNum: null })).toBe(
    "Texts are off for this patient. The text that confirms it was not sent: it is outside the hours for texts.",
  );
  expect(optOutNote({ State: "Unknown", Reason: "NoAnswer", TextNum: 1 })).toMatch(/Do not send another\.$/);
});

// ---- Same for entire family ----

test("a box that is ticked copies only when something of it was changed here, or when somebody ticked it", () => {
  const boxes = (changes: Partial<Draft>, Same: Draft["Same"]) => {
    const before = { ...editingOf().before, Same };
    return boxesToSend(before, { ...before, ...changes });
  };
  const ticked = { Address: true, Phones: true, Notes: false };
  expect(boxes({ LName: "Model" }, ticked)).toEqual({ Address: false, Phones: false, Notes: false });
  expect(boxes({ HmPhone: "(503)555-0177" }, ticked)).toEqual({ Address: true, Phones: false, Notes: false });
  expect(boxes({ Same: { ...ticked, Notes: true } }, ticked)).toEqual({ Address: false, Phones: false, Notes: true });
  expect(boxes({ Address: "9 Sample Road", Same: { Address: false } }, ticked)).toEqual({ Address: false });
});

test("who of the family has something else by now is named, and who has it already isn't", () => {
  const shown = { PatNum: 912, Address: "1 New St", HmPhone: "(503)555-0100", BillingType: 40 };
  const given = {
    shown,
    next: { Address: "9 Sample Road" },
    members: [
      shown,
      { ...shown, PatNum: 913 },
      { ...shown, PatNum: 914, Address: "9 Sample Road" },
      { ...shown, PatNum: 915, HmPhone: "(503)555-0188", BillingType: 41 },
    ],
  };
  expect(ownValues({ Address: true }, given)).toEqual([{ PatNum: 915, what: ["Home Phone (503)555-0188"] }]);
  expect(ownValues({ BillingAndProviders: true }, given)).toEqual([{ PatNum: 915, what: ["Billing Type"] }]);
});

test("before a box replaces what somebody else has, it is asked; Back saves nothing", async () => {
  const same = { Same: { Address: true } };
  const own = async () => ["Ben Sample: Address 12 Own Street"];
  const no = toolsOf([false], { own });
  expect((await runSave(editingOf(same), opened, no.tools)).kind).toBe("stays");
  expect(no.seen).toEqual(["Replace what others have?"]);
  const yes = toolsOf([true], { own });
  expect((await runSave(editingOf(same), opened, yes.tools)).kind).toBe("saved");
  expect(yes.seen.at(-1)).toMatchObject({ SameForFamily: { Address: true } });
  // Of one that opened ticked the version says it.
  const open = editingOf({ Address: "9 Sample Road" });
  const Same = { Address: true };
  const ticked = { ...open, before: { ...open.before, Same }, now: { ...open.now, Same } };
  const quiet = toolsOf([], { own });
  expect((await runSave(ticked, opened, quiet.tools)).kind).toBe("saved");
  expect(quiet.seen).toEqual([{ Patient: { Address: "9 Sample Road" }, SameForFamily: { Address: true } }]);
});

test("whom a box left as they are is named after the save, where the server says so", async () => {
  const data = { ...windowOf(), MembersNotChanged: [913, 914] };
  const save = async () => ({ ok: true, etag: '"2"', data }) as const;
  const { tools } = toolsOf([], { save });
  const one = { Same: { Address: true } };
  expect(await runSave(editingOf(one), opened, tools)).toMatchObject({
    notes: ["Kept as it was: Sample 913, Sample 914, Address"],
  });
  const two = { Same: { Address: true, Phones: true } };
  expect(await runSave(editingOf(two), opened, tools)).toMatchObject({
    notes: ["Kept as it was: Sample 913, Sample 914"],
  });
});
