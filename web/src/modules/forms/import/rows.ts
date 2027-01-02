// SPDX-License-Identifier: AGPL-3.0-or-later
// What a filled sheet says beside what the chart has, line by line, and which lines are taken over. After FormSheetImport.cs of the Windows app.
import type { Schemas } from "../../../api/types";
import type { ListRows } from "../../../app/lists";
import { type Day, shortDate } from "../../../ui/dates";
import { fieldOf, nameOf } from "../fill/paper";
import { hintFor, isSameName, type Names } from "./alike";
import {
  type Answers,
  answersOf,
  birthdateOf,
  isMaskedDate,
  isMaskedNumber,
  phoneText,
  type SheetField,
  stateText,
  yesNoOf,
} from "./reading-form";

export type Chart = Schemas["PatientFormImportWindow"];
type Body = Schemas["PatientFormImport"];
type PatientBody = NonNullable<Body["Patient"]>;
type Health = Required<Pick<NonNullable<Body["Health"]>, "Allergies" | "Problems" | "Medications">>;

/** How the value is changed: typed, chosen from a few, or looked up. "shown": it is there to be compared, and isn't taken over here. */
export type Kind =
  | "text"
  | "phone"
  | "date"
  | "choice"
  | "yes-no"
  | "medication"
  | "referral"
  | "family"
  | "shown"
  /** Of an eForm. It does what stands in it, or nothing. */
  | "act"
  /** Of an eForm. How the patient is related to who has the insurance. */
  | "relation";
export interface Choice {
  value: string;
  text: string;
}

/**
 * It goes into the chart as "Other" in the patient's own words, so that nothing of it is lost or changed. Into the practice's list it comes only when
 * somebody says so; where that list has no "Other", this is the only way.
 */
export interface Unlisted {
  toList: boolean;
  hasOther: boolean;
  /** The chart has it as "Other" already, in these words. Then there is nothing to do but to put it into the list. */
  inChart?: string;
}
export interface Row {
  key: string;
  section: string;
  name: string;
  kind: Kind;
  /** On the chart. */
  now: string;
  nowText: string;
  /** On the form, as it says it. Null: the form doesn't ask. */
  given: string | null;
  /** What goes to the chart if it is ticked: a date as the API writes it, the name of a choice, "Y" or "N", a number. */
  value: string;
  valueText: string;
  isTicked: boolean;
  /** Why it can't be ticked. */
  why?: string | undefined;
  /** Why nothing can be imported as long as it is ticked. */
  fault?: string | undefined;
  /** What somebody should know before they tick it. */
  hint?: string | undefined;
  choices?: readonly Choice[];
  /** The chart's own value isn't shown to everybody; this one can be asked for. */
  masked?: "SSN" | "Birthdate" | undefined;
  /** The entry of the chart that the line is about. */
  entry?: number | null;
  /** There is nothing left to do with it: the chart has it. */
  isSettled?: boolean | undefined;
  /** A name that the practice's list of allergies or problems lacks. */
  unlisted?: Unlisted | undefined;
  /** Of an eForm: the question as the patient read it, where the line has another name. */
  question?: string | undefined;
  /** Of an eForm: it waits for a person, and the line can't say what to do with it. */
  isWaiting?: boolean | undefined;
  /**
   * Of an eForm that says "None" of the line's section. "stops": an entry of the chart, where the form names none. "keeps": one that stays, as the form
   * names others all the same. A list: the line of that "None" itself, with those others.
   */
  none?: "stops" | "keeps" | readonly string[] | undefined;
  /** Of a medical history: the patient wrote it into a box that no field of the chart belongs to. */
  isWrittenToo?: boolean | undefined;
  /** Of an eForm: what is sent when it is ticked. */
  does?: Does | undefined;
  /** Of an eForm: why a value can't be taken. */
  check?: ((value: string) => string | undefined) | undefined;
}
type HealthItems = NonNullable<Body["Health"]>;
export type Does =
  | { to: "Allergies"; item: NonNullable<HealthItems["Allergies"]>[number] }
  | { to: "Problems"; item: NonNullable<HealthItems["Problems"]>[number] }
  | { to: "Medications"; item: NonNullable<HealthItems["Medications"]>[number] }
  | { to: "Insurance"; item: Omit<Schemas["InsPendingToCreate"], "Relationship"> }
  | { to: "PatField"; item: NonNullable<Body["PatFields"]>[number] }
  | { to: "Vital"; item: Exclude<keyof NonNullable<HealthItems["Vitals"]>, "DateTaken"> };

/** What somebody has changed, by the key of the line. */
export type Edits = Readonly<Record<string, { value?: string; isTicked?: boolean | undefined; toList?: boolean }>>;

type Medication = Pick<ListRows["Medications"], "MedicationNum" | "MedName" | "GenericNum" | "IsHidden">;
export interface Around {
  /** Every name of the practice's lists, hidden ones too. */
  known: Known;
  sheet: Pick<Schemas["Sheet"], "SheetType" | "IsWebForm">;
  fields: readonly SheetField[];
  chart: Chart;
  lists: {
    Referrals: readonly Pick<ListRows["Referrals"], "ReferralNum" | "FName" | "MName" | "LName" | "IsHidden">[];
    Medications: readonly Medication[];
    /** The names that the practice's lists offer. */
    allergies: readonly string[];
    DiseaseDefs: readonly Pick<ListRows["DiseaseDefs"], "DiseaseName" | "IsHidden">[];
  };
  region: string;
  today: Day;
}

// ---- Words -----------------------------------------------------------------------------------------------------------------------------

const same = (...names: readonly string[]): readonly Choice[] => names.map((name) => ({ value: name, text: name }));
const genders = same("Male", "Female", "Unknown", "Other");
const positions = same("Single", "Married", "Child", "Widowed", "Divorced");
const methods: readonly Choice[] = [
  { value: "None", text: "None" },
  { value: "DoNotCall", text: "Do not call" },
  { value: "HmPhone", text: "Home phone" },
  { value: "WkPhone", text: "Work phone" },
  { value: "WirelessPh", text: "Wireless phone" },
  { value: "Email", text: "E-mail" },
  { value: "SeeNotes", text: "See notes" },
  { value: "Mail", text: "Mail" },
  { value: "TextMessage", text: "Text" },
];
const students: readonly Choice[] = [
  { value: "N", text: "Nonstudent" },
  { value: "P", text: "Part-time" },
  { value: "F", text: "Full-time" },
];
export const yesNo: readonly Choice[] = [
  { value: "Y", text: "Yes" },
  { value: "N", text: "No" },
];
const textIn = (choices: readonly Choice[], value: string) => choices.find((one) => one.value === value)?.text ?? value;

export const referralName = ({ FName, MName, LName }: { FName?: string; MName?: string; LName?: string }): string =>
  [FName, MName, LName].filter(Boolean).join(" ");

/** A brand with its generic behind it, as the fields of a medical history are filled. */
function medicationName(MedicationNum: number, list: readonly Medication[]): string {
  const one = list.find((each) => each.MedicationNum === MedicationNum);
  if (!one) return "";
  const generic = list.find((each) => each.MedicationNum === one.GenericNum);
  return generic && generic !== one ? `${one.MedName}(${generic.MedName})` : (one.MedName ?? "");
}

/** A line's value in words. */
export function wordsOf(row: Pick<Row, "kind" | "choices">, value: string, { lists }: Pick<Around, "lists">): string {
  if (row.kind === "date") return shortDate(value);
  if (row.choices) return textIn(row.choices, value);
  if (row.kind === "medication") return medicationName(Number(value), lists.Medications);
  if (row.kind === "referral") {
    const found = lists.Referrals.find((one) => String(one.ReferralNum) === value);
    return found ? referralName(found) : "";
  }
  return value;
}

// ---- The patient -----------------------------------------------------------------------------------------------------------------------

const noAnswer = "The form has no new answer.";
const personal = "Personal";
const address = "Address and Home Phone";

/** An empty answer takes nothing away: the chart's own value stays, until somebody of the staff changes it. */
const line = (key: string, section: string, name: string, kind: Kind, now: string, given: string): Row => {
  const value = given || now;
  return {
    key,
    section,
    name,
    kind,
    now,
    nowText: now,
    given,
    value,
    valueText: value,
    isTicked: value !== now,
  };
};

export function patientRows({ sheet, chart, lists, region, today }: Around, form: Answers): Row[] {
  const { Patient, Note } = chart;
  const rows: Row[] = [];
  const text = (
    key: keyof typeof Patient,
    name: string,
    { from = key, section = personal, write = (given: string) => given, kind = "text" as Kind } = {},
  ) => {
    const given = form.typed(from);
    if (given !== null) rows.push(line(key, section, name, kind, String(Patient[key] ?? ""), write(given)));
  };
  const phone = { write: phoneText, kind: "phone" as const };
  const choice = (key: keyof typeof Patient, name: string, choices: readonly Choice[], given: string | null) => {
    if (given === null) return;
    const now = String(Patient[key] ?? "");
    const isKnown = choices.some((one) => one.value === given);
    const row = line(key, personal, name, "choice", now, isKnown ? given : "");
    rows.push({
      ...row,
      choices,
      nowText: textIn(choices, now),
      given: textIn(choices, given),
      valueText: textIn(choices, row.value),
      hint: given && !isKnown ? "The chart has no such choice." : undefined,
    });
  };
  const method = (name: string) => (form.isTransfer ? form.typed(name) : form.ticked(name));

  text("LName", "Last Name");
  text("FName", "First Name");
  text("MiddleI", "Middle Initial");
  text("Preferred", "Preferred Name");
  choice("Gender", "Gender", genders, form.ticked("Gender"));
  choice("Position", "Position", positions, form.ticked("Position"));

  const born = form.typed("Birthdate");
  if (born !== null) {
    const isHidden = Patient.Birthdate === undefined;
    const now = Patient.Birthdate ?? "";
    const isNone = !born || isMaskedDate(born);
    const isFromWeb = Boolean(sheet.IsWebForm) && !form.isTransfer;
    const read = isNone ? null : birthdateOf(born, { isFromWeb, region, today });
    const value = isNone ? now : (read ?? "");
    rows.push({
      ...line("Birthdate", personal, "Birthdate", "date", now, value),
      nowText: isHidden ? "Masked" : shortDate(now),
      given: read ? shortDate(read) : born,
      value,
      valueText: isNone && isHidden ? "Masked" : read || isNone ? shortDate(value) : "Invalid date",
      isTicked: !isNone && (chart.BirthdateDiffers ?? value !== now),
      why: isNone ? noAnswer : undefined,
      fault: isNone || read ? undefined : "Invalid date",
      masked: isHidden ? "Birthdate" : undefined,
    });
  }
  const number = form.typed("SSN");
  if (number !== null) {
    const isNone = !number || isMaskedNumber(number, Patient.SSN);
    const row = line("SSN", personal, "SSN", "text", Patient.SSN, isNone ? "" : number.replaceAll("-", ""));
    rows.push({
      ...row,
      given: isNone ? number : row.given,
      isTicked: !isNone && (chart.SSNDiffers ?? row.isTicked),
      why: isNone ? noAnswer : undefined,
      masked: /^[xX*•]/.test(Patient.SSN) ? "SSN" : undefined,
    });
  }

  text("WkPhone", "Work Phone", phone);
  text("WirelessPhone", "Wireless Phone", phone);
  const carrier = form.typed("wirelessCarrier");
  if (carrier !== null)
    rows.push({
      ...shown("wirelessCarrier", personal, "Wireless Carrier", "", carrier),
      why: "The wireless carrier can't be imported.",
    });
  text("Email", "E-mail");
  choice("PreferContactMethod", "Preferred Contact", methods, method("PreferContactMethod"));
  choice("PreferConfirmMethod", "Preferred Confirmation", methods, method("PreferConfirmMethod"));
  choice("PreferRecallMethod", "Preferred Recall", methods, method("PreferRecallMethod"));

  const referred = form.typed("referredFrom");
  if (referred !== null) {
    const now = chart.ReferredFrom
      ? lists.Referrals.find((one) => one.ReferralNum === chart.ReferredFrom?.ReferralNum)
      : null;
    const row = line("referredFrom", personal, "Referred From", "referral", "", "");
    rows.push(
      chart.ReferredFrom
        ? {
            ...shown("referredFrom", personal, "Referred From", now ? referralName(now) : "A source", referred),
            why: "This patient already has a referral source, and it can't be changed from here.",
          }
        : { ...row, given: referred, why: referred ? "Choose the source first." : noAnswer },
    );
  }
  const student = form.ticked("StudentStatus");
  const studentKey = { Nonstudent: "N", Parttime: "P", Fulltime: "F" }[student ?? ""] ?? student;
  choice("StudentStatus", "Student Status", students, studentKey);
  rows.push(...emergencyRows(Note, form));

  if (!form.has(...addressFields)) return rows;
  if (chart.Members.length > 1) {
    const box = "addressAndHmPhoneIsSameEntireFamily";
    const given = form.has(box) ? (form.isTicked(box) ? "Yes" : "No") : null;
    const now = chart.IsAddressSameForFamily ? "Yes" : "No";
    const isTicked = (given ?? now) === "Yes";
    rows.push({
      key: "family",
      section: address,
      name: "Same for entire family",
      kind: "family",
      now,
      nowText: now,
      given,
      value: "Yes",
      valueText: isTicked ? "Yes" : "No",
      isTicked,
    });
  }
  const there = { section: address };
  text("Address", "Address", there);
  text("Address2", "Address2", there);
  text("City", "City", there);
  if (form.typed("State") !== null) text("State", "State", { ...there, write: stateText });
  else text("State", "State", { ...there, from: "StateNoValidation" as "State" });
  text("Zip", "Zip", there);
  text("HmPhone", "Home Phone", { ...there, ...phone });
  return rows;
}

// ---- What is compared as one thing -------------------------------------------------------------------------------------------------------

const street = ["Address", "Address2", "City", "State", "Zip"] as const;
/** The same but for capitals, blanks and, of a number, its punctuation. */
function isAlike(one: string, other: string, isNumber = false): boolean {
  const simple = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
  const digits = (text: string) => text.replace(/\D/g, "");
  return (
    simple(one) === simple(other) ||
    (isNumber && !/[a-z]/i.test(one + other) && digits(one) !== "" && digits(one) === digits(other))
  );
}

/**
 * The fields of the patient that somebody has to compare before the chart's own are written over, by their names. An address is one thing, and so
 * are an emergency contact's name and phone: where one part differs, or the chart has a street or a name that the form doesn't give, every part is
 * named that isn't the same on both, so that no address is put together of two unseen (EFormImport.KeepWhatTheChartHas).
 */
export function toCompare(rows: readonly Row[], { Patient, Note }: Chart): readonly string[] {
  const rowOf = (key: string) => rows.find((row) => row.key === key);
  const together = (chart: readonly (readonly [key: string, name: string, now: string])[], isNumber = false) => {
    const parts = chart.map(([key, name, now]) => {
      const given = (rowOf(key)?.value ?? "").trim() && rowOf(key)?.given ? (rowOf(key)?.value ?? "") : "";
      return { name, now: now.trim(), given, isSame: isAlike(now, given, isNumber && key === "ICEPhone") };
    });
    const [first] = parts;
    const isAnother = Boolean(first?.now) && !first?.isSame;
    const isNew = parts.some((one) => one.given && !one.isSame);
    const isOther = parts.some((one) => one.given && one.now && !one.isSame);
    return isNew && (isAnother || isOther) ? parts.filter((one) => !one.isSame).map(({ name }) => name) : [];
  };
  const isOne = (key: string) => (street as readonly string[]).includes(key) || key.startsWith("ICE");
  const alone = rows.filter(
    (row) =>
      [personal, address].includes(row.section) &&
      !isOne(row.key) &&
      row.kind !== "family" &&
      row.isTicked &&
      (row.now || row.masked) &&
      !["None", "Unknown"].includes(row.now) &&
      !isAlike(row.now, row.value, row.kind === "phone"),
  );
  return [
    ...alone.map(({ name }) => name),
    ...together(street.map((key) => [key, key, String(Patient[key] ?? "")] as const)),
    ...together(
      [
        ["ICEName", "ICE Name", Note.ICEName],
        ["ICEPhone", "ICE Phone", Note.ICEPhone],
      ],
      true,
    ),
  ];
}

/** What of the chart would stand beside something new, as the lines are ticked now. */
export interface Mixed {
  /** The line above which it is said: the first of them. */
  above: string;
  text: string;
}
/**
 * A new street beside the chart's old city: nobody lives there. So it is with a new name beside the old phone of the emergency contact. It is for
 * the staff to decide, and the page says which of the chart's own parts stay.
 */
export function mixedOf(rows: readonly Row[], { Patient, Note }: Chart): readonly Mixed[] {
  const mixed = (chart: readonly (readonly [key: string, name: string, now: string])[]): readonly Mixed[] => {
    const parts = chart.map(([key, name, before]) => {
      const row = rows.find((one) => one.key === key);
      const now = before.trim();
      const isOnForm = Boolean(row?.given?.trim());
      const isSame = Boolean(row) && isOnForm && isAlike(now, row?.value ?? "", key === "ICEPhone");
      const isNew = Boolean(row?.isTicked) && !isAlike(now, row?.value ?? "", key === "ICEPhone");
      return { key, name, now, isOnForm, isSame, isNew };
    });
    const [first] = parts;
    const above = parts.find(({ key }) => rows.some((row) => row.key === key))?.key;
    const isAnother = parts.some((one) => one.isNew && one.now) || (Boolean(first?.now) && !first?.isSame);
    const fresh = parts.filter((one) => one.isNew);
    const stays = parts.filter((one) => one.now && !one.isNew && !one.isSame);
    if (!above || stays.length === 0 || !isAnother || fresh.length === 0) return [];
    const named = (one: (typeof parts)[number]) =>
      `${one.name} “${one.now}” (${one.isOnForm ? "not ticked" : "the form gives none"})`;
    return [
      {
        above,
        text: `Beside the new ${fresh.map(({ name }) => name).join(", ")} the chart's own ${stays.length === 1 ? "stays" : "stay"}: ${stays.map(named).join(", ")}.`,
      },
    ];
  };
  return [
    ...mixed(street.map((key) => [key, key, String(Patient[key] ?? "")] as const)),
    ...mixed([
      ["ICEName", "ICE Name", Note.ICEName],
      ["ICEPhone", "ICE Phone", Note.ICEPhone],
    ]),
  ];
}

const addressFields = [
  ..."addressAndHmPhoneIsSameEntireFamily Address Address2 City State StateNoValidation Zip HmPhone".split(" "),
];
const emergencyRows = ({ ICEName, ICEPhone }: Chart["Note"], form: Answers): Row[] => {
  const [name, phone] = [form.typed("ICEName"), form.typed("ICEPhone")];
  return [
    ...(name === null ? [] : [line("ICEName", personal, "ICE Name", "text", ICEName, name)]),
    ...(phone === null ? [] : [line("ICEPhone", personal, "ICE Phone", "phone", ICEPhone, phoneText(phone))]),
  ];
};

/** Only to be compared. */
const shown = (key: string, section: string, name: string, now: string, given: string): Row => ({
  ...line(key, section, name, "shown", now, given),
  value: "",
  valueText: "",
  isTicked: false,
});

// ---- Insurance -------------------------------------------------------------------------------------------------------------------------

/** What the patient says of it, or what was read from the picture of the card, beside the coverage of that place. */
export function insuranceRows({ chart }: Around, form: Answers): Row[] {
  return ([1, 2] as const).flatMap((place) => {
    const section = `Insurance Policy ${place}`;
    const has = chart.Coverages[place - 1];
    const sides = place === 1 ? ["PrimaryInsFront", "PrimaryInsBack"] : ["SecondaryInsFront", "SecondaryInsBack"];
    const cards = sides.map((side) => chart.InsuranceCards.find((one) => one.ImageCaptureType === side)?.Read);
    type Read = keyof NonNullable<Chart["InsuranceCards"][number]["Read"]>;
    const row = (key: string, name: string, now: string, given: string | null, read?: Read) =>
      given === null
        ? []
        : [
            shown(
              `ins${place}${key}`,
              section,
              name,
              now,
              given || (read && cards.map((card) => card?.[read]).find(Boolean)) || "",
            ),
          ];
    const typed = (key: string) => form.typed(`ins${place}${key}`);
    const subscriber = [...chart.Members, ...chart.OtherPatients].find((one) => one.PatNum === has?.Subscriber);
    const phone = typed("CarrierPhone");
    return [
      ...row(
        "Relat",
        "Relationship",
        has?.Relationship ?? "",
        form.isTransfer ? typed("Relat") : form.ticked(`ins${place}Relat`),
      ),
      ...row("Subscriber", "Subscriber", subscriber?.FName ?? "", typed("SubscriberNameF"), "SubscriberName"),
      ...row("SubscriberID", "Subscriber ID", has?.SubscriberID ?? "", typed("SubscriberID"), "SubscriberID"),
      ...row("CarrierName", "Carrier", has?.CarrierName ?? "", typed("CarrierName"), "CarrierName"),
      ...row("CarrierPhone", "Phone", has?.CarrierPhone ?? "", phone && phoneText(phone), "CarrierPhone"),
      ...row("EmployerName", "Employer", has?.EmployerName ?? "", typed("EmployerName"), "EmployerName"),
      ...row("GroupName", "Group Name", has?.GroupName ?? "", typed("GroupName"), "EmployerName"),
      ...row("GroupNum", "Group Num", has?.GroupNum ?? "", typed("GroupNum"), "GroupNum"),
    ];
  });
}

const isInsurance = ({ key }: Row) => /^ins[12]/.test(key);
/** The form says something about insurance that the chart doesn't have. */
export const hasNewInsurance = (rows: readonly Row[]): boolean =>
  rows.some(
    (row) =>
      isInsurance(row) && row.given && !isSameName(row.given, row.now) && !(row.now && /Subscriber$/.test(row.key)),
  );

// ---- Medical history -------------------------------------------------------------------------------------------------------------------

/** An allergy, a problem or a medication of the patient. */
interface Entry {
  number: number;
  name: string;
  /** What tells two of the same name apart. */
  text: string;
  isActive: boolean;
}

const isSameText = (one: string, other: string) =>
  isSameName(one.replaceAll("\r\n", "\n"), other.replaceAll("\r\n", "\n"));
const areDifferent = (entries: readonly Entry[]) =>
  entries.some(({ text }) => !isSameText(text, entries[0]?.text ?? ""));
const withText = (name: string, { text }: Entry) => (text.trim() ? `${name} (${text.trim()})` : name);

const nothingToChange = "There is nothing to change on the chart.";
const whichOne = "The patient has several of this name: choose which one is meant.";

/** A Yes or No of the form. What is ticked sets the patient's entry active or inactive, or adds one. */
function healthRow(key: string, section: string, name: string, now: string, entry: Entry | null, given: string): Row {
  return {
    ...line(key, section, name, "yes-no", now, given),
    choices: yesNo,
    nowText: textIn(yesNo, now),
    given: textIn(yesNo, given),
    value: given,
    valueText: textIn(yesNo, given),
    isTicked: given !== "" && given !== now && !(now === "" && given === "N"),
    entry: entry?.number ?? null,
  };
}

/** The form says No to a name that the patient has more than once: a line for each. None is ticked when nobody can tell which one is meant. */
function eachOfOneName(row: Row, name: string, entries: readonly Entry[], isUnknown: boolean): Row[] {
  return entries.map((entry, at) => ({
    ...row,
    key: at === 0 ? row.key : `${row.key} ${entry.number}`,
    name: entries.length > 1 ? withText(name, entry) : row.name,
    entry: entry.number,
    isTicked: !isUnknown,
    hint: isUnknown ? whichOne : undefined,
  }));
}

/** "Other", and not what. `texts`: what the chart calls its own entries of that name. Nothing to say when one of them is as vague. */
export function vagueWords(texts: readonly string[]): string | undefined {
  const named = texts.map((one) => one.replace(/\s+/g, " ").trim());
  if (named.includes("")) return undefined;
  const has =
    named.length > 0 ? ` The chart has ${named.map((one) => `“${one}”`).join(", ")}, which may be another one.` : "";
  return `The form says "Other", and not what.${has} Ask the patient.`;
}

export interface Known {
  allergies: readonly string[];
  problems: readonly string[];
}
/** What the lines need of the practice's lists: the names that are offered, and all there are. */
export function listsOf<L extends Omit<Around["lists"], "allergies">>(
  lists: L,
  allergies: readonly { Description?: string; IsHidden?: boolean }[],
): { lists: L & Pick<Around["lists"], "allergies">; known: Known } {
  const named = (all: typeof allergies) => all.map((one) => one.Description ?? "");
  return {
    lists: { ...lists, allergies: named(allergies.filter(({ IsHidden }) => !IsHidden)) },
    known: { allergies: named(allergies), problems: lists.DiseaseDefs.map(({ DiseaseName }) => DiseaseName ?? "") },
  };
}
/** What the list lacks, also among its hidden names. "Other" alone is no name. */
export function unlistedIn(names: readonly string[], name: string): Unlisted | undefined {
  const has = (wanted: string) => names.some((one) => isSameName(one, wanted));
  return has(name) || isSameName(name, "Other") ? undefined : { toList: false, hasOther: has("Other") };
}
/** An entry that the chart has as "Other", with its words; nothing where the list has them. */
export const unlistedEntry = (names: readonly string[], { name, text }: Pick<Entry, "name" | "text">) => {
  const words = text.trim();
  const unlisted = isSameName(name, "Other") && words ? unlistedIn(names, words) : undefined;
  return unlisted && { ...unlisted, inChart: words };
};
export const unlistedText = ({ toList, hasOther, inChart }: Unlisted): string =>
  inChart
    ? toList
      ? "It is added to the practice's list, and the chart's entry becomes it."
      : "The chart has it as “Other”, in the patient's own words, as the practice's list lacks it."
    : toList
      ? "It is added to the practice's list under this name."
      : hasOther
        ? "The practice's list doesn't have it: it goes in as “Other”, in the patient's own words."
        : noPlace;
const noPlace =
  "The practice's list doesn't have it, and has no “Other” to keep it under: it can only be added to the list.";
/** By its name, and as "Other" by its words. */
const isCalled = ({ name, text }: Pick<Entry, "name" | "text">, wanted: string): boolean =>
  isSameName(name, wanted) || (isSameName(name, "Other") && !isSameName(wanted, "Other") && isSameName(text, wanted));

const ofHealth: readonly (string | undefined)[] = ["Allergies", "Problems", "Medications"];
/** An answer for a field of the chart that has something else. What is missing of an insurance is asked about by itself. */
const isElse = ({ kind, given, nowText, valueText, isSettled, section }: Row): boolean =>
  !["shown", "act", "family"].includes(kind) &&
  !section.includes("Insurance") &&
  !isSettled &&
  Boolean(given?.trim()) &&
  valueText.trim() !== nowText.trim();
const saysNone = (section: string) => `The form says that the patient has no ${section.toLowerCase()}`;
/** Why these become inactive, where the patient didn't answer about them one by one but ticked "None". */
export const stoppedByNone = (stops: readonly Row[]): readonly string[] => [
  ...new Set(stops.flatMap(({ none, section }) => (none === "stops" ? [`${saysNone(section)}.`] : []))),
];

/**
 * Where the form says "None" and the chart keeps one all the same, or the form names one itself. One of the two is wrong, and a person says which before
 * the form is closed: afterwards nothing tells of it any more.
 */
export const againstNone = (rows: readonly Row[]): readonly string[] =>
  ["Allergies", "Problems"].flatMap((section) => {
    const own = rows.filter((row) => row.section === section && row.none);
    const namesOf = (none: Row["none"]) =>
      own.flatMap((row) => (row.none === none && !row.isTicked ? [row.name] : [])).join(", ");
    const says = saysNone(section);
    const named = own.flatMap(({ none }) => (typeof none === "object" ? none : []));
    const [kept, others] = [namesOf("stops"), namesOf("keeps")];
    if (named.length > 0)
      return [`${says}, and names all the same: ${named.join(", ")}.${others && ` The chart keeps: ${others}.`}`];
    return kept ? [`${says}, but the chart keeps: ${kept}.`] : [];
  });

/** What a form says and would be left out, and nobody has decided that. What stands against a "None" is asked about by itself. */
export const leftOutIn = (rows: readonly Row[], edits: Edits): readonly Row[] =>
  rows.filter((row) => {
    const { key, unlisted, isTicked, does, isWaiting } = row;
    if (isTicked || row.none || edits[key]?.isTicked !== undefined) return false;
    return (
      (isWaiting && !unlisted?.toList) || ofHealth.includes(does?.to) || (unlisted && !unlisted.inChart) || isElse(row)
    );
  });

/** Allergies and problems: a box for Yes, one for No, or both, of each name on the form. */
function boxRows(
  start: string,
  section: string,
  entries: readonly Entry[],
  known: readonly string[],
  form: Answers,
): Row[] {
  const fields = form.startingWith(start);
  const names = [...new Set(fields.map(({ FieldName = "" }) => FieldName))];
  return names.flatMap((fieldName) => {
    const name = fieldName.slice(start.length);
    const given = yesNoOf(fields.filter((one) => one.FieldName === fieldName));
    const all = entries.filter((one) => isCalled(one, name));
    const active = all.filter((one) => one.isActive);
    const now = active.length > 0 ? "Y" : all.length > 0 ? "N" : "";
    const row = healthRow(fieldName, section, name, now, active[0] ?? all[0] ?? null, given);
    if (given === "Y" && active.length > 0 && isSameName(name, "Other"))
      return [{ ...row, hint: vagueWords(active.map(({ text }) => text)) }];
    const [own] = active;
    const unlisted =
      all.length === 0 ? unlistedIn(known, name) : given === "Y" && own ? unlistedEntry(known, own) : undefined;
    if (given !== "N" || active.length === 0) return [{ ...row, unlisted }];
    const isUnknown = (isSameName(name, "Other") && areDifferent(active)) || !all[0]?.isActive;
    return eachOfOneName(row, name, active, isUnknown);
  });
}

/** The medications that the form was filled with, each with its boxes, and below them what the patient typed. */
function medicationRows(entries: readonly Entry[], form: Answers): Row[] {
  const section = "Medications";
  const fields = form.startingWith("inputMed").filter(({ FieldValue }) => (FieldValue ?? "").trim());
  const printed = fields.filter((one) => one.FieldType === "OutputText");
  const active = entries.filter((one) => one.isActive);
  const boxes = form.startingWith("checkMed");
  const numberOf = ({ FieldName = "" }: SheetField) => FieldName.slice("inputMed".length);
  const answerTo = (field: SheetField) => yesNoOf(boxes.filter((box) => numberOf(box) === numberOf(field)));
  const known = printed.flatMap((field): Row[] => {
    const name = (field.FieldValue ?? "").trim();
    const given = answerTo(field);
    const all = active.filter((one) => isSameName(one.name, name));
    // The form has a name only. Of one that is there more than once, its fields go with the patient's in their order, as they were filled.
    const alike = printed.filter((one) => isSameName(one.FieldValue, name));
    const at = alike.indexOf(field);
    const entry = all[Math.min(at, all.length - 1)] ?? null;
    const row = healthRow(field.FieldName ?? name, section, name, entry ? "Y" : "N", entry, given);
    if (!entry || (all.length === 1 && alike.length === 1)) return [row];
    const isAllNo = alike.every((one) => answerTo(one) === "N");
    const isUnknown = isAllNo
      ? areDifferent(all) && alike.length < all.length
      : areDifferent(all) || alike.length > all.length;
    const named = all.length > 1 ? { ...row, name: withText(name, entry) } : row;
    const isLeft = given === "N" && (isUnknown || at >= all.length);
    const own = isLeft ? { ...named, isTicked: false, hint: isUnknown ? whichOne : undefined } : named;
    const isLast = at === alike.length - 1;
    // What the form has no field for.
    return isAllNo && isLast && at < all.length ? eachOfOneName(own, name, all.slice(at), isUnknown) : [own];
  });
  const typed = fields
    .filter((one) => one.FieldType !== "OutputText")
    .map((field): Row => {
      const given = (field.FieldValue ?? "").trim();
      const row = line(field.FieldName ?? given, section, given, "medication", "", "");
      return { ...row, given: "Yes", why: "Choose the medication first.", entry: null };
    });
  return [...known, ...typed];
}

interface HealthEntries {
  allergies: readonly Entry[];
  problems: readonly Entry[];
  medications: readonly Entry[];
}
function entriesOf({ chart }: Around): HealthEntries {
  return {
    allergies: chart.Allergies.map((one) => ({
      number: one.AllergyNum,
      name: one.Description ?? "",
      text: one.Reaction,
      isActive: one.IsActive,
    })),
    problems: chart.Problems.map((one) => ({
      number: one.DiseaseNum,
      name: one.Description ?? "",
      text: one.PatNote,
      isActive: one.IsActive,
    })),
    medications: chart.Medications.map((one) => ({
      number: one.MedicationPatNum,
      name: one.GenericName ? `${one.MedName}(${one.GenericName})` : one.MedName,
      text: one.PatNote,
      isActive: one.IsActive,
    })),
  };
}

/** What a name that is added looks almost like. One that is entered as "Other" is called by its text. */
function withHints(rows: readonly Row[], entries: HealthEntries, { chart, lists }: Around): Row[] {
  const called = ({ name, text }: Entry) => (isSameName(name, "Other") ? text : name);
  const namesOf = (of: readonly Entry[], listed: readonly (string | undefined)[], isMedication = false): Names => ({
    active: of.filter((one) => one.isActive).map(called),
    stopped: of.filter((one) => !one.isActive).map(called),
    listed: listed.map((one) => one ?? ""),
    isMedication,
  });
  const plain = chart.Medications.map((one, at) => ({ ...(entries.medications[at] as Entry), name: one.MedName }));
  const notHidden = <One extends { IsHidden?: boolean }>(all: readonly One[]) => all.filter((one) => !one.IsHidden);
  const allergies = namesOf(entries.allergies, lists.allergies);
  const problems = namesOf(
    entries.problems,
    notHidden(lists.DiseaseDefs).map((one) => one.DiseaseName),
  );
  const medications = namesOf(
    plain,
    notHidden(lists.Medications).map((one) => one.MedName),
    true,
  );
  return rows.map((row) => {
    if (row.hint || row.entry !== null || (row.kind !== "medication" && row.value !== "Y")) return row;
    const names = /^allergy:/.test(row.key) ? allergies : /^problem:/.test(row.key) ? problems : medications;
    return { ...row, hint: hintFor(row.name, names) || undefined };
  });
}

function healthRows(around: Around, form: Answers): Row[] {
  const entries = entriesOf(around);
  return [
    ...emergencyRows(around.chart.Note, form),
    ...boxRows("allergy:", "Allergies", entries.allergies, around.known.allergies, form),
    ...medicationRows(entries.medications, form),
    ...boxRows("problem:", "Problems", entries.problems, around.known.problems, form),
    ...writtenToo(around.fields),
  ];
}

const nameless = "In a box without a name";
/** A box that says nothing by its words. */
const isNoNews = (text: string) => /^(?:no|none|nothing|n\/?a|-+)\.?$/i.test(text.trim());
/**
 * "Other allergies not listed above" is a box of the practice's own, and the chart has no field for it. So each that is filled has a line, by its label on
 * the paper, and is asked about before the form is closed.
 */
function writtenToo(fields: readonly SheetField[]): Row[] {
  const onPaper = fields.map((field) => fieldOf(field, ""));
  return onPaper
    .filter(
      ({ FieldType, FieldName, FieldValue }) => FieldType === "InputField" && FieldName === "misc" && FieldValue.trim(),
    )
    .map((field) => {
      const name = nameOf(field, onPaper);
      return {
        ...shown(
          `also ${field.SheetFieldNum}`,
          "Also written by the patient",
          name === "Field" ? nameless : name,
          "",
          field.FieldValue.trim(),
        ),
        hint: "It doesn't go into the chart by itself. Enter by hand what belongs there.",
        isWrittenToo: true,
      };
    });
}
const ofHealthWords =
  /allerg|reaction|condition|problem|illness|disease|medication|medicine|surger|operation|hospital|pregnan/i;
/**
 * What is asked about before the form is closed: only what may be about health, or else the doctor's name would bring the question at nearly every
 * history, and it would be clicked away unread. Of a box without a name nobody can know.
 */
export const writtenTooOf = (rows: readonly Row[]): readonly Row[] =>
  rows.filter(
    ({ isWrittenToo, name, given }) =>
      isWrittenToo && !isNoNews(given ?? "") && (name === nameless || ofHealthWords.test(name)),
  );

// ---- All of them, with what somebody has changed ----------------------------------------------------------------------------------------

/** The line as it stands now that somebody has changed it. */
export function edited(row: Row, edit: Edits[string] | undefined, around: Around): Row {
  const { value = row.value } = edit ?? {};
  const isOther = edit?.value !== undefined;
  // What is changed by hand is meant; the rest of what stood at the line was about the form's own answer.
  const now: Row = isOther
    ? {
        ...row,
        value,
        valueText: wordsOf(row, value, around),
        why: undefined,
        fault: row.check?.(value),
        ...(row.check && { hint: row.check(value) }),
        isTicked: value !== row.now || Boolean(row.masked),
      }
    : row;
  const isPicked = now.kind === "medication" || now.kind === "referral";
  // Only what is added goes into a list, or as "Other".
  const isAdded = now.kind === "act" || (now.kind === "yes-no" && value === "Y") || Boolean(row.unlisted?.inChart);
  const unlisted = row.unlisted && isAdded ? { ...row.unlisted, toList: edit?.toList ?? false } : undefined;
  const why =
    unlisted && !unlisted.hasOther && !unlisted.toList
      ? noPlace
      : now.kind === "relation"
        ? (row.why ?? (value ? undefined : "Choose first how the patient is related to the subscriber."))
        : isPicked && !value
          ? (row.why ?? noAnswer)
          : now.kind === "yes-no" && !value
            ? noAnswer
            : now.kind === "yes-no" && value === "N" && now.entry === null
              ? nothingToChange
              : now.kind === "choice" && !value
                ? noAnswer
                : now.why;
  const isTicked = unlisted?.inChart ? unlisted.toList : !why && (edit?.isTicked ?? (unlisted?.toList || now.isTicked));
  return {
    ...now,
    why,
    isTicked,
    unlisted,
    does: unlisted ? listing(now.does, unlisted) : now.does,
    ...(now.kind === "family" && { valueText: isTicked ? "Yes" : "No" }),
  };
}

const listing = (does: Row["does"], { toList }: Unlisted): Row["does"] => {
  const Unlisted = toList ? "Definition" : "Other";
  if (does?.to === "Allergies") return { to: does.to, item: { ...does.item, Unlisted } };
  return does?.to === "Problems" ? { to: does.to, item: { ...does.item, Unlisted } } : does;
};

/** The line begins with the form's answer, and what somebody has changed since comes on top of it. */
export function rowsOf(around: Around, edits: Edits = {}): Row[] {
  const form = answersOf(around.fields);
  const isHistory = around.sheet.SheetType === "MedicalHistory";
  const rows = isHistory ? healthRows(around, form) : [...patientRows(around, form), ...insuranceRows(around, form)];
  const now = rows.map((row) => edited(row, edits[row.key], around));
  return isHistory ? withHints(now, entriesOf(around), around) : now;
}

/** Whether the line brings something new to the chart. The address of the family alone is no answer of its own. */
export const isNew = (row: Row): boolean => row.isTicked && (row.kind !== "family" || row.now === "No");

/** What makes an allergy, a problem or a medication of the chart inactive. A person is asked about all of it once more, by name. */
export const stopsOf = (rows: readonly Row[]): readonly Row[] =>
  rows.filter(({ isTicked, kind, value, entry, does }) => {
    if (!isTicked) return false;
    if (does) return typeof does.item === "object" && "Do" in does.item && does.item.Do === "Stop";
    return kind === "yes-no" && value === "N" && Boolean(entry);
  });

// ---- What is sent ----------------------------------------------------------------------------------------------------------------------

const noteFields = new Set(["ICEName", "ICEPhone"]);
const addressKeys = new Set(addressFields);

/** What of the patient's record is sent, also the one source who sent them. */
export function patientPart(
  rows: readonly Row[],
  around: Around,
): Pick<Body, "Patient" | "Note" | "IsAddressSameForFamily" | "ReferralNum"> {
  const ticked = rows.filter(isNew);
  const fields = (of: (row: Row) => boolean) =>
    Object.fromEntries(
      ticked.filter(of).map(({ key, kind, value }) => [key, kind === "date" && !value ? null : value]),
    );
  const ofPatient = new Set(Object.keys(around.chart.Patient)).add("Birthdate");
  const Patient = fields(({ key }) => ofPatient.has(key)) as PatientBody;
  const Note = fields(({ key }) => noteFields.has(key)) as NonNullable<Body["Note"]>;
  const referral = ticked.find(({ kind }) => kind === "referral");
  const family = rows.find(({ kind }) => kind === "family");
  const toFamily = family?.isTicked && (isNew(family) || ticked.some(({ key }) => addressKeys.has(key)));
  return {
    ...(Object.keys(Patient).length > 0 && { Patient }),
    ...(Object.keys(Note).length > 0 && { Note }),
    ...(toFamily && { IsAddressSameForFamily: true }),
    ...(referral && { ReferralNum: Number(referral.value) }),
  };
}

/** One save for all of it. `isDone`: nothing of the form is left for later. */
export function bodyOf(SheetNum: number, rows: readonly Row[], around: Around, { isDone }: { isDone: boolean }): Body {
  const health = healthOf(rows.filter(isNew), around);
  return {
    Source: "Sheet",
    SheetNum,
    ...patientPart(rows, around),
    ...(health && { Health: health }),
    ...(isDone && { IsImported: true }),
  };
}

/** What is stopped comes before what is added, so that nothing is stopped that the same form adds. */
function healthOf(ticked: readonly Row[], { lists }: Around): Health | null {
  const Health: Health = { Allergies: [], Problems: [], Medications: [] };
  // What the chart has as "Other" goes into the list with saves of its own (toList.ts).
  const rows = ticked.filter(
    ({ kind, unlisted }) => !unlisted?.inChart && (kind === "yes-no" || kind === "medication"),
  );
  if (rows.length === 0) return null;
  for (const { key, name, kind, value, entry, unlisted } of [...rows].sort(
    (a, b) => Number(b.value === "N") - Number(a.value === "N"),
  )) {
    const Do = value === "N" ? "Stop" : "Reactivate";
    if (key.startsWith("allergy:"))
      Health.Allergies.push(
        entry
          ? { Do, AllergyNum: entry }
          : { Do: "Add", Name: key.slice("allergy:".length), Unlisted: unlisted?.toList ? "Definition" : "Other" },
      );
    else if (key.startsWith("problem:"))
      Health.Problems.push(
        entry
          ? { Do, DiseaseNum: entry, ...(value === "N" && { KeepDateStop: true }) }
          : { Do: "Add", Name: key.slice("problem:".length), Unlisted: unlisted?.toList ? "Definition" : "Other" },
      );
    else if (kind === "medication") Health.Medications.push({ Do: "Add", MedicationNum: Number(value) });
    else if (entry) Health.Medications.push({ Do, MedicationPatNum: entry });
    else {
      const listed = lists.Medications.find((one) =>
        isSameName(medicationName(one.MedicationNum ?? 0, lists.Medications), name),
      );
      Health.Medications.push({
        Do: "Add",
        ...(listed?.MedicationNum ? { MedicationNum: listed.MedicationNum } : { Name: name }),
      });
    }
  }
  return Health;
}

/** The lines whose value on the chart isn't any more what stood beside the answer when somebody decided. */
export function changedSince(before: readonly Row[], after: readonly Row[]): readonly Row[] {
  const found = new Map(after.map((row) => [row.key, row]));
  return before.filter((row) => {
    const now = found.get(row.key);
    return isNew(row) && (!now || now.now !== row.now || now.entry !== row.entry);
  });
}
