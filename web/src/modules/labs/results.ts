// SPDX-License-Identifier: AGPL-3.0-or-later
// Medical labs in words: orders and the reports that came from a laboratory, their results, what is out of range, and times as HL7 writes them.
import type { Schemas } from "../../api/types";
import { type Day, shortDate, timeText } from "../../ui/dates";
import type { MarkKind } from "../../ui/Mark";

export type Order = Schemas["EhrLab"];
export type OrderWhole = Schemas["EhrLabWhole"];
export type Result = Schemas["EhrLabResultWhole"];
export type Panel = Schemas["LabPanel"];
export type PanelResult = Schemas["LabResult"];
export type Report = Schemas["MedLabReport"];
export type ReportResult = Schemas["MedLabReportResult"];
export type ReportRow = Schemas["MedLabOrder"];

// ---- Times ---------------------------------------------------------------------------------------------------------------------------

export interface Hl7Time {
  day: Day;
  /** Since midnight; nothing when only the day is known. */
  minutes: number | null;
}

/** "20261112113000-0800". Without a whole day it is no time that one can show as one. */
export function timeIn(text: string | undefined): Hl7Time | null {
  const found = /^(\d{4})(\d\d)(\d\d)(?:(\d\d)(\d\d)?)?(?:\d\d(?:\.\d{1,4})?)?(?:[+-]\d{4})?$/.exec(text ?? "");
  if (!found) return null;
  const [, year, month, date, hour, minute = "00"] = found;
  return { day: `${year}-${month}-${date}`, minutes: hour === undefined ? null : Number(hour) * 60 + Number(minute) };
}
const two = (number: number) => String(number).padStart(2, "0");
export const timeTo = ({ day, minutes }: Hl7Time): string =>
  day.replaceAll("-", "") + (minutes === null ? "" : `${two(Math.floor(minutes / 60))}${two(minutes % 60)}00`);
/** What isn't written as HL7 wants it stands as it came: another system's message may have anything. */
export function timeShown(text: string | undefined): string {
  const time = timeIn(text);
  if (!time) return text ?? "";
  return [shortDate(time.day), time.minutes !== null && timeText(time.minutes)].filter(Boolean).join(" ");
}

// ---- What is out of range ------------------------------------------------------------------------------------------------------------

/** The word always stands there. The color only repeats it. */
export interface Flag {
  text: string;
  kind: MarkKind;
}
const out = (text: string): Flag => ({ text, kind: "danger" });
const heed = (text: string): Flag => ({ text, kind: "attention" });
const plain = (text: string): Flag => ({ text, kind: "plain" });

/** Of an order's result, which can have several: their names in the API, in the order of the list in the old window. */
export const orderFlags: Record<string, Flag> = {
  A: out("Abnormal"),
  _gt: out("Above Scale"),
  H: out("High"),
  HH: out("Panic High"),
  _lt: out("Below Scale"),
  L: out("Low"),
  LL: out("Panic Low"),
  B: plain("Better"),
  I: heed("Intermediate"),
  MS: heed("Moderately Susceptible"),
  _null: plain("No Range"),
  N: plain("Normal"),
  R: heed("Resistant"),
  D: heed("Change Down"),
  U: heed("Change Up"),
  S: plain("Susceptible"),
  AA: out("Very Abnormal"),
  VS: plain("Very Susceptible"),
  W: heed("Worse"),
};
/** Of a laboratory's report. */
export const reportFlags: Record<NonNullable<ReportResult["AbnormalFlag"]>, Flag | null> = {
  None: null,
  _gt: out("Panic High"),
  _lt: out("Panic Low"),
  A: out("Abnormal"),
  AA: out("Critical Abnormal"),
  H: out("High"),
  HH: out("Alert High"),
  I: heed("Intermediate"),
  L: out("Low"),
  LL: out("Alert Low"),
  NEG: plain("Negative"),
  POS: heed("Positive"),
  R: heed("Resistant"),
  S: plain("Susceptible"),
};
const panelFlags: Record<NonNullable<PanelResult["AbnormalFlag"]>, Flag | null> = {
  None: null,
  Below: out("Low"),
  Normal: null,
  Above: out("High"),
};
/** A flag that this page doesn't know is shown as it came, and never left out. */
export const flagsOf = (flags: string | undefined): readonly Flag[] =>
  (flags ?? "")
    .split(",")
    .map((one) => one.trim())
    .filter((one) => one !== "" && one !== "N")
    .map((one) => orderFlags[one] ?? heed(one));

// ---- Results as rows -----------------------------------------------------------------------------------------------------------------

export interface ResultRow {
  key: number;
  /** The test it belongs to, above the first of its results. */
  group?: string | undefined;
  name: string;
  value: string;
  units: string;
  range: string;
  flags: readonly Flag[];
  comments: string;
  /** Which of the laboratories below did it. */
  lab?: string | undefined;
  /** The file that the laboratory sent for it. */
  DocNum?: number | undefined;
}
const numberText = (number: number | undefined) => String(number ?? 0);

/** What an order's result says depends on its type. */
export function valueText(one: Partial<Schemas["EhrLabResult"]>): string {
  switch (one.ValueType) {
    case "CE":
    case "CWE":
      return one.ObservationValueCodedElementText || (one.ObservationValueCodedElementTextAlt ?? "");
    case "DT":
    case "TS":
      return timeShown(one.ObservationValueDateTime);
    case "TM":
      return one.ObservationValueTime ?? "";
    case "NM":
      return numberText(one.ObservationValueNumeric);
    case "SN": {
      const between = one.ObservationValueSeparatorOrSuffix ?? "";
      const second = between && `${between}${numberText(one.ObservationValueNumber2)}`;
      return `${one.ObservationValueComparator ?? ""}${numberText(one.ObservationValueNumber1)}${second}`;
    }
    case "FT":
    case "ST":
    case "TX":
      return one.ObservationValueText ?? "";
    default:
      return "";
  }
}
/** A note has its comments with this sign between them. */
export const commentsIn = (notes: readonly { Comments?: string }[] | undefined): readonly string[] =>
  (notes ?? []).flatMap(({ Comments = "" }) => Comments.split("^")).filter(Boolean);
/** What can't be in a comment, as it means something in a message. */
export const withoutSigns = (text: string): string => text.replace(/[|^~\\&#]/g, "");

export const nameOfResult = (one: Partial<Schemas["EhrLabResult"]>): string =>
  one.ObservationIdentifierText ||
  one.ObservationIdentifierTextAlt ||
  one.ObservationIdentifierTextOriginal ||
  one.ObservationIdentifierID ||
  one.ObservationIdentifierIDAlt ||
  "Unknown test";

export const orderResults = (results: readonly Partial<Result>[]): readonly ResultRow[] =>
  results.map((one, index) => ({
    key: one.EhrLabResultNum || -index - 1,
    name: nameOfResult(one),
    value: valueText(one),
    units: one.UnitsID || one.UnitsText || one.UnitsIDAlt || "",
    range: one.ReferenceRange ?? "",
    flags: flagsOf(one.AbnormalFlags),
    comments: commentsIn(one.Notes).join(" · "),
  }));

export const panelResults = (results: readonly PanelResult[]): readonly ResultRow[] =>
  results.map((one) => {
    const flag = panelFlags[one.AbnormalFlag ?? "None"];
    return {
      key: one.LabResultNum ?? 0,
      name: one.TestName || one.TestID || "Unknown test",
      value: one.ObsValue ?? "",
      units: one.ObsUnits ?? "",
      range: one.ObsRange ?? "",
      flags: flag ? [flag] : [],
      comments: "",
    };
  });

/** The laboratory asked that a result which was never done isn't shown. One that only holds a file has a line for the file. */
const isShown = ({ ResultStatus, ObsValue, Note, DocNum }: ReportResult) =>
  Boolean(ObsValue || Note || DocNum) || (ResultStatus !== "F" && ResultStatus !== "X");

export function reportResults({ Reports, Results, Facilities }: Report): readonly ResultRow[] {
  const labs = new Map(Facilities.map((one, index) => [one.MedLabFacilityNum, two(index + 1)]));
  let last: string | undefined;
  return Results.filter(isShown).map((one) => {
    const order = Reports.find((each) => each.MedLabNum === one.MedLabNum);
    // A test that the laboratory added because of a result belongs to the one before it.
    const test = order && order.ActionCode !== "G" ? (order.ObsTestDescript ?? "") : last;
    const isNext = test !== last;
    last = test;
    const flag = reportFlags[one.AbnormalFlag ?? "None"];
    return {
      key: one.MedLabResultNum ?? 0,
      group: isNext && test !== one.ObsText ? test : undefined,
      name: one.ObsText || (one.DocNum ? "File" : one.ObsID || "Unknown test"),
      value: one.ObsValue === "TNP" ? "Test Not Performed" : (one.ObsValue ?? ""),
      units: one.ObsUnits ?? "",
      range: one.ReferenceRange ?? "",
      flags: flag ? [flag] : [],
      comments: one.Note ?? "",
      lab: one.FacilityNums.flatMap((number) => labs.get(number) ?? []).join(", "),
      DocNum: one.DocNum || undefined,
    };
  });
}

// ---- Orders --------------------------------------------------------------------------------------------------------------------------

export const orderNumberOf = ({ PlacerOrderNum, FillerOrderNum }: Order): string =>
  PlacerOrderNum || FillerOrderNum || "";

const stateWords: Partial<Record<NonNullable<Order["ResultStatus"]>, string>> = {
  C: "corrected",
  P: "preliminary",
  A: "more to come",
  R: "not verified",
};
/** "4 results, preliminary", "Waiting", "Canceled" */
export function resultsIn({ ResultCount = 0, ResultStatus }: Order): Flag {
  if (ResultStatus === "X") return plain("Canceled");
  if (ResultCount === 0) return heed("Waiting");
  const word = ResultStatus && stateWords[ResultStatus];
  const text = [`${ResultCount} ${ResultCount === 1 ? "result" : "results"}`, word].filter(Boolean).join(", ");
  return { text, kind: word && ResultStatus !== "C" ? "attention" : "good" };
}

/** One line of the list: an order, or results of 2011, which are only to read. */
export type OrderRow = {
  key: string;
  sort: string;
  test: string;
  time: string;
  number: string;
  provider: string;
  state: Flag;
} & ({ order: Order; panel?: never } | { panel: Panel; order?: never });

export function orderRows(
  orders: readonly Order[],
  panels: readonly Panel[],
  results: readonly PanelResult[],
  timeOf: (time: string) => string,
): readonly OrderRow[] {
  return [
    ...orders.map((order): OrderRow => {
      const time = order.ResultDateTime || order.ObservationDateTimeStart || "";
      return {
        key: `order ${order.EhrLabNum}`,
        sort: time,
        time: timeShown(time),
        test: order.UsiText || order.UsiTextOriginal || order.UsiTextAlt || order.UsiID || "",
        number: orderNumberOf(order),
        provider: [order.OrderingProviderLName, order.OrderingProviderFName].filter(Boolean).join(", "),
        state: resultsIn(order),
        order,
      };
    }),
    ...panels.map((panel): OrderRow => {
      const own = results.filter((one) => one.LabPanelNum === panel.LabPanelNum);
      const time = own.find((one) => one.DateTimeTest)?.DateTimeTest ?? "";
      return {
        key: `panel ${panel.LabPanelNum}`,
        sort: time.replace(/\D/g, "").slice(0, 14),
        time: time && timeOf(time),
        test: panel.ServiceName || panel.ServiceId || "",
        number: "",
        provider: "",
        state: plain(`${own.length} ${own.length === 1 ? "result" : "results"}, 2011`),
        panel,
      };
    }),
  ].toSorted((one, other) => other.sort.localeCompare(one.sort) || other.key.localeCompare(one.key));
}

// ---- Reports -------------------------------------------------------------------------------------------------------------------------

const reportStates: Record<Schemas["ResultStatus"], Flag> = {
  C: heed("Corrected"),
  F: { text: "Final", kind: "good" },
  I: heed("Incomplete"),
  P: heed("Preliminary"),
  X: plain("Canceled"),
};
export const reportState = (one: Pick<ReportRow, "IsPreliminary" | "ResultStatus">): Flag | null =>
  one.IsPreliminary ? reportStates.P : one.ResultStatus ? reportStates[one.ResultStatus] : null;

/** Each text once, however often the laboratory repeats it. */
export function eachOnce(texts: readonly (string | undefined)[]): readonly string[] {
  const kept: string[] = [];
  for (const text of texts) {
    const own = text?.trim();
    if (own && !kept.some((one) => one.toLowerCase().includes(own.toLowerCase()))) kept.push(own);
  }
  return kept;
}

/** Whom the laboratory's message names, from its patient segment: what of it the person may not see is empty there. */
export function messagePatient(segment: string | undefined): string {
  const fields = (segment ?? "").split("|");
  const [last = "", first = "", middle = ""] = (fields[5] ?? "").split("~")[0]?.split("^") ?? [];
  const name = [last, [first, middle].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const born = timeIn((fields[7] ?? "").split("^")[0]);
  return [name, born && `born ${shortDate(born.day)}`].filter(Boolean).join(", ");
}

const differing = {
  Name: "name",
  Birthdate: "birth date",
  NameAndBirthdate: "name and birth date",
} as const;
/** What to say about whose it is, or nothing when it fits. */
export function whoseWords({ Reports, Patient }: Report): { text: string; isAnother: boolean } | null {
  if (!Patient) {
    const who = Reports.map((one) => messagePatient(one.OriginalPIDSegment)).find(Boolean);
    return {
      text: who ? `The laboratory's message is for ${who}.` : "The laboratory's message names nobody.",
      isAnother: false,
    };
  }
  const other = Reports.find((one) => one.PatientDifference);
  if (!other?.PatientDifference) return null;
  const who = messagePatient(other.OriginalPIDSegment) || "a patient without a name or birth date";
  return {
    text: `The laboratory's message is for ${who}. It has another ${differing[other.PatientDifference]} than this chart. Check that the lab belongs here, or move it to its patient.`,
    isAnother: true,
  };
}
