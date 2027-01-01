// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands between a click on Save and the save, one after the other in the order of the Windows app: faults end it, questions go on with
// their answer. Nothing is sent before all of it is through.
import { readDate } from "../../../ui/dates";
import { type Address, isToCheck } from "./address";
import { readDayTime } from "./dates";
import { type Draft, type Field, tooLong } from "./draft";
import { type EditLists, isOn, regionOf, same, usesAllRaces } from "./lists";
import { type About, requiredFields } from "./required";
import { siteNum } from "./save";
import { wrongRaces } from "./typing";

/** What was answered since the click. The next click asks anew. */
export interface Answered {
  isSsnOk?: boolean;
  isMissingOk?: boolean;
  /** The postal service was asked, or staff said to go on without it. */
  isAddressDone?: boolean;
}

export type Step =
  | { kind: "fault"; field?: Field; text: string }
  | { kind: "ask"; answer: "isSsnOk" | "isMissingOk"; field?: Field; text: string }
  | { kind: "check address" }
  | { kind: "save" };

export interface Editing {
  before: Draft;
  now: Draft;
  isNew: boolean;
  /** Of the fields that are shown. */
  labels: Partial<Record<Field, string>>;
  about: About;
  lists: EditLists;
}

const fault = (text: string, field?: Field): Step => ({ kind: "fault", text, ...(field && { field }) });

export const missingQuestion =
  "Required fields are missing or incorrect.  Click OK to save anyway or Cancel to return and finish editing patient information.";

const additional = "OTH";

/** 123-45-6789, or not a number of America at all. */
const isSsn = (text: string): boolean => /^\d{3}-\d{2}-\d{4}$/.test(text);
/** Somebody typed or pasted what a screen masks. */
const isMasked = (text: string): boolean => /^[x*•]{2,}[a-z\d]{0,4}$/i.test(text.replaceAll(/[-.\s]/g, ""));

function checkLength({ now, labels }: Editing): Step | undefined {
  for (const [field, label] of Object.entries(labels) as [Field, string][]) {
    const text = tooLong(field, label, now[field]);
    if (text) return fault(text, field);
  }
  return undefined;
}

function checkTyped({ before, now, about, lists }: Editing, { isSsnOk, isMissingOk }: Answered): Step | undefined {
  const { today, isBirthdateHidden } = about;
  const isWrong = (field: "Birthdate" | "DateFirstVisit" | "AdmitDate" | "DischargeDate") =>
    readDate(now[field], today).fault !== null;
  if (!isBirthdateHidden && isWrong("Birthdate"))
    return fault("Patient's Birthdate is not a valid or allowed date.", "Birthdate");
  const dates = isOn(lists, "EasyHideHospitals")
    ? (["DateFirstVisit"] as const)
    : (["DateFirstVisit", "AdmitDate", "DischargeDate"] as const);
  const wrong = dates.find(isWrong);
  if (wrong) return fault("Please fix data entry errors first.", wrong);
  if (readDayTime(now.DateTimeDeceased, today).fault !== null)
    return fault("Date time deceased is invalid.", "DateTimeDeceased");
  if (!/^\d{0,6}$/.test(now.AskToArriveEarly.trim())) return fault("Ask To Arrive Early invalid.", "AskToArriveEarly");
  if (!now.PriProv) return fault("Primary provider must be set.", "PriProv");
  // The short list leaves out by itself what can't be together.
  if (usesAllRaces(lists) && now.Races !== before.Races) {
    const text = wrongRaces(now.Races, about.ethnicities);
    if (text) return fault(text, "Races");
  }
  if (now.SSN !== before.SSN && now.SSN) {
    if (isMasked(now.SSN)) return fault("Please enter the whole number.  A masked one cannot be saved.", "SSN");
    if (regionOf(lists) === "US" && !isSsn(now.SSN) && !isSsnOk)
      return { kind: "ask", answer: "isSsnOk", field: "SSN", text: "SSN not valid. Continue anyway?" };
  }
  if (!isMissingOk && requiredFields(now, about, lists).some((one) => one.missing))
    return {
      kind: "ask",
      answer: "isMissingOk",
      text: missingQuestion,
    };
  return undefined;
}

function checkData({ now, isNew, about, lists }: Editing): Step | undefined {
  if (!now.LName) return fault("Last Name must be entered.", "LName");
  if (now.County && !lists.Counties.some((one) => same(one.CountyName, now.County)))
    return fault(
      "County name invalid. The County entered is not present in the list of Counties. Please add the new County.",
      "County",
    );
  if (now.SexualOrientation === additional && !now.SexualOrientationNote.trim())
    return fault("Sexual orientation must be specified.", "SexualOrientationNote");
  if (now.GenderIdentity === additional && !now.GenderIdentityNote.trim())
    return fault("Gender identity must be specified.", "GenderIdentityNote");
  if (siteNum(now.Site, lists) === undefined) return fault("Invalid Site description.", "Site");
  if (regionOf(lists) === "CA" && now.CanadianEligibilityCode === 1 && !now.SchoolName && isGrownUp(now, about))
    return fault("School should be entered if full-time student and patient is 18 or older.", "SchoolName");
  if (isNew && !isOn(lists, "EasyNoClinics") && !isOn(lists, "ClinicAllowPatientsAtHeadquarters") && !now.ClinicNum)
    return fault(
      "Current settings for clinics do not allow patients to be added to the 'Unassigned' clinic. Please select a clinic.",
      "ClinicNum",
    );
  return undefined;
}

function isGrownUp({ Birthdate }: Draft, { today, age, isBirthdateHidden }: About): boolean {
  if (isBirthdateHidden) return (age ?? 0) >= 18;
  const born = readDate(Birthdate, today).value;
  return born !== null && `${Number(born.slice(0, 4)) + 18}${born.slice(4)}` <= today;
}

export function nextStep(editing: Editing, answered: Answered): Step {
  const { before, now, isNew, lists } = editing;
  const typed = checkLength(editing) ?? checkTyped(editing, answered);
  if (typed) return typed;
  if (!answered.isAddressDone && isToCheck(before, now, isNew, lists)) return { kind: "check address" };
  return checkData(editing) ?? { kind: "save" };
}

export const withAddress = (now: Draft, address: Address): Draft => ({ ...now, ...address });
