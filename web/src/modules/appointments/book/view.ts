// SPDX-License-Identifier: AGPL-3.0-or-later
// A view of the appointment book: which operatories and providers have a column, and what stands on an appointment. The rules are those of
// the Windows app (ApptViewItemL.cs).
import { prefOf } from "../../../app/lists";
import { type Block, type BookLists, minutesOf, type Operatory, type Provider } from "./answers";

/** One thing that a view shows on an appointment. */
export interface Fact {
  key: number;
  /** As the program names it in its source: "PatientName", "ASAP_A". */
  name: string;
  color: number;
  /** From the top; in the upper right corner; in the lower right one. */
  at: "Main" | "UR" | "LR";
  /** A field that the practice has made, of the appointment or the patient. */
  field?: { of: "Appointment" | "Patient"; name: string };
}

export interface View {
  /** 0 is the view "none". */
  number: number;
  operatories: readonly Operatory[];
  providers: readonly Provider[];
  facts: readonly Fact[];
  /** Lines of text in one step of time. */
  linesPerStep: number;
  isInRow: { UR: boolean; LR: boolean };
  /** In minutes: what is at the top when the book opens. */
  startsAt: number;
  /** Instead, where the day's work or the first appointment begins (`firstOf` in hours.ts). */
  startsWithWork: boolean;
  /** In pixels. */
  narrowestOperatory: number;
  /** An appointment stands in the operatory of its other provider too (mirrors.ts). */
  hasMirrors: boolean;
}

/** In a view's record some have a longer name. */
const longNames: Record<string, string> = {
  "ASAP[A]": "ASAP_A",
  "Patient number and name": "ChartNumAndName",
  "Patient number": "ChartNumber",
  "HasDiscount[D]": "HasDiscount_D",
  "HasFamilyBalance[$]": "HasFamilyBalance",
  "HasIns[I]": "HasIns_I",
  "InsToSend[!]": "InsToSend_excl",
  "IsLate[L]": "IsLate_L",
  "MedOrPremed[+]": "MedOrPremed_plus",
  "Prophy/PerioPastDue[P]": "ProphyPerioPastDue_P",
  "RecallPastDue[R]": "RecallPastDue_R",
  "VerifyIns[V]": "VerifyIns_V",
};

const black = 0xff000000 | 0;
const darkRed = 0xff8b0000 | 0;
const plainFacts: readonly Fact[] = (
  [
    ["PatientName", black],
    ["ASAP", darkRed],
    ["MedUrgNote", darkRed],
    ["PremedFlag", darkRed],
    ["Lab", darkRed],
    ["Procs", black],
    ["Note", black],
  ] as const
).map(([name, color], key) => ({ key, name, color, at: "Main" }));

const byOrder = (one: { ItemOrder: number }, other: { ItemOrder: number }) => one.ItemOrder - other.ItemOrder;

/**
 * The views in the practice's order; the first twelve have a key. With clinics those of the clinic one works in, 0 being the headquarters with
 * the views of no clinic.
 */
export const viewsOf = (lists: BookLists, clinic: number | undefined = 0): BookLists["ApptViews"] =>
  lists.ApptViews.filter(
    (one) => prefOf(lists.Prefs, "EasyNoClinics") !== "0" || (one.ClinicNum || 0) === clinic,
  ).toSorted(byOrder);

/** With "only those who work that day": whether this operatory has somebody, by the hours of the day. */
function isStaffed(operatory: Operatory, view: BookLists["ApptViews"][number], blocks: readonly Block[]): boolean {
  const isHere = !view.ClinicNum || view.ClinicNum === operatory.ClinicNum;
  const [after, before] = [minutesOf(view.OnlySchedAfterTime), minutesOf(view.OnlySchedBeforeTime)];
  return blocks.some((block) => {
    const [start, stop] = [minutesOf(block.StartTime), minutesOf(block.StopTime)];
    if (block.SchedType !== "Provider" || start === 0 || start === stop || !isHere) return false;
    if (after > 0 && (start < after || stop < after)) return false;
    if (before > 0 && (start > before || stop > before)) return false;
    return block.OperatoryNums.length > 0
      ? block.OperatoryNums.includes(operatory.OperatoryNum)
      : operatory.ProvDentist === block.ProvNum;
  });
}

/** `number` of a view that is gone is the view "none", which shows all there is. */
export function viewFor(number: number, lists: BookLists, blocks: readonly Block[], isWeek = false): View {
  const operatories = lists.Operatories.filter((one) => !one.IsHidden).sort(byOrder);
  const providers = lists.Providers.filter((one) => !one.IsHidden).sort(byOrder);
  const view = lists.ApptViews.find((one) => one.ApptViewNum === number);
  if (!view)
    return {
      number: 0,
      operatories,
      providers,
      facts: plainFacts,
      linesPerStep: 1,
      isInRow: { UR: false, LR: false },
      startsAt: 8 * 60,
      startsWithWork: false,
      narrowestOperatory: 0,
      hasMirrors: false,
    };
  const items = lists.ApptViewItems.filter((one) => one.ApptViewNum === number && !one.IsMobile).sort(
    (one, other) => one.ElementOrder - other.ElementOrder,
  );
  const shown = operatories
    .filter((one) => items.some((item) => item.OpNum === one.OperatoryNum))
    // In a week each operatory has somebody on one day or another.
    .filter((one) => isWeek || !view.OnlyScheduledProvs || isStaffed(one, view, blocks));
  return {
    number,
    operatories: shown,
    providers: providers.filter((one) => items.some((item) => !item.OpNum && item.ProvNum === one.ProvNum)),
    facts: items
      .filter((item) => !item.OpNum && !item.ProvNum)
      .map((item) => {
        const own = lists.ApptFieldDefs.find((one) => item.ApptFieldDefNum === one.ApptFieldDefNum);
        const ofPatient = lists.PatFieldDefs.find((one) => item.PatFieldDefNum === one.PatFieldDefNum);
        return {
          key: item.ApptViewItemNum,
          name: longNames[item.ElementDesc] ?? item.ElementDesc,
          color: item.ElementColor,
          // The colored procedures always stand in the middle, wherever the view has them.
          at: item.ElementDesc === "ProcsColored" ? "Main" : item.ElementAlignment,
          ...(own && { field: { of: "Appointment", name: own.FieldName } as const }),
          ...(!own && ofPatient && { field: { of: "Patient", name: ofPatient.FieldName } as const }),
        };
      }),
    linesPerStep: Math.max(1, view.RowsPerIncr),
    isInRow: { UR: view.StackBehavUR === "Horizontal", LR: view.StackBehavLR === "Horizontal" },
    startsAt: minutesOf(view.ApptTimeScrollStart),
    startsWithWork: view.IsScrollStartDynamic,
    narrowestOperatory: view.WidthOpMinimum,
    hasMirrors: view.ShowMirroredAppts === true,
  };
}
