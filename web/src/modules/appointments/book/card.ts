// SPDX-License-Identifier: AGPL-3.0-or-later
// What the card of an appointment says when the mouse rests on it: the practice's own list of fields, in its order
// (ControlApptPanel.BubbleDraw, AppointmentPeriodTables.cs).
import { type MaySeeAlerts, othersNotShown } from "../../../app/alertsShown";
import type { ListRows } from "../../../app/lists";
import { prefOf } from "../../../app/lists";
import { longDate, shortDate, timeText } from "../../../ui/dates";
import { dollars } from "../../../ui/money";
import { onItsWay } from "../payer/words";
import { type BookLists, lengthOf, minutesOf, type Patient } from "./answers";
import { type About, ageOf, alertOf, insuranceOf, labOf, nameIn, providersOf, textOf } from "./facts";

export type CardLine =
  { kind: "line" } | { kind: "text"; field: string; text: string; tone: "plain" | "danger" | "note"; color?: number };
export interface Card {
  title: string;
  hasPicture: boolean;
  lines: readonly CardLine[];
}

/** Where the practice has chosen none. */
const usual = [
  ["Patient Name", "Patient Picture", "Appt Day", "Appt Date", "Appt Time", "Appt Length", "Provider", "Production"],
  ["Confirmed", "ASAP", "Med Flag", "Med Note", "Lab", "Procedures", "Note", "Horizontal Line", "PatNum", "ChartNum"],
  ["Billing Type", "Age", "Home Phone", "Work Phone", "Wireless Phone", "Contact Methods", "Insurance"],
  ["Address Note", "Fam Note", "Appt Mod Note"],
].flat();

export function cardFields(rows: readonly ListRows["DisplayFields"][]): readonly string[] {
  const own = rows
    .filter((one) => one.Category === "AppointmentBubble")
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => one.InternalName);
  return own.length > 0 ? own : usual;
}

const needsReferrals = new Set(["ReferralFrom", "ReferralTo", "Referral From With Phone", "Referral To With Phone"]);
export const hasReferrals = (fields: readonly string[]): boolean => fields.some((name) => needsReferrals.has(name));

const red = new Set(["ASAP", "Med Flag", "Med Note", "Lab", "Address Note", "Fam Note", "Appt Mod Note"]);
/** "eng" is English. */
const languages = new Intl.DisplayNames("en-US", { type: "language", fallback: "code" });

/** "1 Hr, 20 Min" */
export function lengthText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${hours > 0 ? `${hours} ${hours === 1 ? "Hr" : "Hrs"}, ` : ""}${minutes % 60} Min`;
}

function languageOf({ Language }: Patient): string {
  try {
    return Language && (languages.of(Language) ?? Language);
  } catch {
    // One of the practice's own.
    return Language;
  }
}

function contactOf({ PreferConfirmMethod, PreferContactMethod, PreferRecallMethod }: Patient): string {
  const all = { Confirm: PreferConfirmMethod, Contact: PreferContactMethod, Recall: PreferRecallMethod };
  return Object.entries(all)
    .flatMap(([name, method]) => (method && method !== "None" ? `${name} Method: ${method}` : []))
    .join("\n");
}

type Referrals = readonly ListRows["Referrals"][];
function referralsOf(patient: Patient, type: "RefFrom" | "RefTo", rows: Referrals, withPhone: boolean): string {
  const numbers = new Set(patient.Referrals.flatMap((one) => (one.RefType === type ? one.ReferralNum : [])));
  const names = rows
    .filter((one) => numbers.has(one.ReferralNum))
    .map((one) => `${one.LName}, ${one.FName}${withPhone ? ` ${one.Telephone || "(No Phone Number)"}` : ""}`);
  if (names.length === 0) return "";
  return [`Referred ${type === "RefFrom" ? "From" : "To"}${withPhone ? " With Phone" : ""}:`, ...names].join("\n");
}

export interface CardAbout extends Omit<About, "patient"> {
  patient: Patient;
  lists: BookLists;
  referrals: Referrals;
  /** The alerts by name; for others the card says only that there is one. */
  maySeeAlerts: MaySeeAlerts;
}

function textFor(name: string, about: CardAbout): string {
  const { appointment, patient, lists, referrals } = about;
  const fact = (of: string) => textOf({ name: of } as Parameters<typeof textOf>[0], about);
  const day = appointment.AptDateTime?.slice(0, 10) ?? "";
  const labeled = (label: string, text: string) => text && `${label}${text}`;
  const def = (number: number | null) => lists.Defs.find((one) => one.DefNum === number)?.ItemName ?? "";
  const phones = { "Home Phone": "HmPhone", "Work Phone": "WkPhone", "Wireless Phone": "WirelessPhone" } as const;
  switch (name) {
    case "Appt Day":
      return day && (longDate(day).split(",")[0] ?? "");
    case "Appt Date":
      return shortDate(day);
    case "Appt Time": {
      const start = minutesOf(appointment.AptDateTime);
      return day && `${timeText(start)} - ${timeText(start + lengthOf(appointment))}`;
    }
    case "Appt Length":
      return lengthText(lengthOf(appointment));
    case "Provider":
      return providersOf(appointment, lists);
    case "Production":
      return `Production: ${dollars(appointment.Production)}`;
    case "Net Production":
      return `Net Production: ${dollars(appointment.NetProduction)}`;
    case "Estimated Patient Portion":
      return `Est Patient Portion: ${dollars(appointment.PatientPortion)}`;
    case "Confirmed":
      return def(appointment.Confirmed);
    case "ASAP":
      return appointment.Priority === "ASAP" ? "ASAP" : "";
    case "Med Flag":
      return patient.Premed ? "Premedicate" : "";
    case "Med Note":
      return patient.MedUrgNote;
    case "Lab":
      return labOf(appointment);
    case "Procedures":
      return appointment.ProcDescript;
    case "Note": {
      const most = Number(prefOf(lists.Prefs, "AppointmentBubblesNoteLength")) || 0;
      const note = appointment.Note;
      return most > 0 && note.length > most ? `${note.slice(0, most)}...` : note;
    }
    case "PatNum":
      return `PatNum: ${appointment.PatNum}`;
    // The patient's number stands in its place.
    case "ChartNum":
      return String(appointment.PatNum);
    case "Billing Type":
      return def(patient.BillingType);
    case "Age":
      return ageOf(patient);
    case "Home Phone":
    case "Work Phone":
    case "Wireless Phone": {
      const field = phones[name];
      // An empty one says nothing here, as it only takes room.
      return patient[field] && fact(field);
    }
    case "Contact Methods":
      return contactOf(patient);
    case "Address Note":
      return labeled("AddrNote: ", patient.AddrNote);
    case "Fam Note":
      return labeled("FamFinUrgNote: ", patient.FamFinUrgNote);
    case "Appt Mod Note":
      return labeled("ApptModNote: ", patient.ApptModNote);
    case "ReferralFrom":
      return referralsOf(patient, "RefFrom", referrals, false);
    case "ReferralTo":
      return referralsOf(patient, "RefTo", referrals, false);
    case "Referral From With Phone":
      return referralsOf(patient, "RefFrom", referrals, true);
    case "Referral To With Phone":
      return referralsOf(patient, "RefTo", referrals, true);
    case "Language":
      return languageOf(patient);
    case "Email":
      return patient.Email;
    case "Discount Plan":
      return fact("DiscountPlan");
    case "PreAuthFlag": {
      const { preAuth, codes } = appointment.mark ?? { preAuth: "" };
      return preAuth && `${preAuth === onItsWay ? "PreAuth on its way" : "PreAuth needed"}: ${codes}`;
    }
    case "Verify Insurance":
      return appointment.IsInsuranceToVerify ? "Verify Insurance" : "";
    default:
      return "";
  }
}

export function cardOf(fields: readonly string[], about: CardAbout): Card {
  const { mark } = about.appointment;
  const lines = fields.flatMap((field): CardLine[] => {
    // It is the same number as the one before it.
    if (field === "ChartNum" && fields.includes("PatNum")) return [];
    if (field === "Patient Name" || field === "Patient Picture") return [];
    if (field === "Horizontal Line") return [{ kind: "line" }];
    if (field === "Insurance" || field === "Insurance Color")
      return insuranceOf(about).map(({ text, color }) => ({
        kind: "text",
        field: `${field} ${text}`,
        text,
        tone: "plain",
        ...(field === "Insurance Color" && { color }),
      }));
    const text = textFor(field, about).trim();
    if (!text) return [];
    if (field === "PreAuthFlag") {
      const tone = mark?.preAuth === onItsWay ? "plain" : "danger";
      return [{ kind: "text", field, text, tone, ...(mark?.color && { color: mark.color }) }];
    }
    const tone = red.has(field) ? "danger" : field === "Note" ? "note" : "plain";
    return [{ kind: "text", field, text, tone }];
  });
  // Always there, whatever the practice has chosen for the card.
  const isSaid = (text: string) => lines.some((line) => line.kind === "text" && line.text === text);
  const isInFields = about.maySeeAlerts === false && (alertOf(about.patient, true)?.words.some(isSaid) ?? false);
  const words = isInFields ? [othersNotShown] : (alertOf(about.patient, about.maySeeAlerts)?.words ?? []);
  const alerts = words.filter((text) => !isSaid(text));
  lines.unshift(...alerts.map((text): CardLine => ({ kind: "text", field: `Alert ${text}`, text, tone: "danger" })));
  if (mark?.historyLine) lines.push({ kind: "text", field: "Payer history", text: mark.historyLine, tone: "danger" });
  return {
    title: fields.includes("Patient Name")
      ? `${about.appointment.IsNewPatient ? "NP-" : ""}${nameIn(about.patient)}`
      : "",
    hasPicture: fields.includes("Patient Picture"),
    lines,
  };
}

/** Neither the practice nor the view has switched it off. */
export const hasCards = (view: number, { ApptViews, Prefs }: BookLists): boolean => {
  const own = ApptViews.find((one) => one.ApptViewNum === view);
  return own ? !own.IsApptBubblesDisabled : prefOf(Prefs, "AppointmentBubblesDisabled") !== "1";
};
