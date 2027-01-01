// SPDX-License-Identifier: AGPL-3.0-or-later
// Who referred a patient and to whom a patient was referred: what a row says, what may be typed, and what is sent.
import type { Operations, Schemas } from "../../../api/types";
import { areaShown, toothShown } from "../../../app/teeth";
import type { Day } from "../../../ui/dates";
import type { Numbering } from "../../../ui/tooth-chart/teeth";
import type { Lists } from "../lists";

export type Row = Schemas["PatientReferrals"]["RefAttaches"][number];
type Procedure = Schemas["PatientReferrals"]["Procedures"][number];
type Changes = Operations["updateRefAttach"]["Body"];

/** What one may change. */
export interface Draft {
  ReferralNum: number | null;
  RefType: Schemas["ReferralType"];
  RefDate: Day | null;
  RefToStatus: Schemas["ReferralToStatus"];
  DateProcComplete: Day | null;
  ProvNum: number | null;
  Note: string;
  IsTransitionOfCare: boolean;
}

const real = (day: Day | null | undefined): Day | null => (day && day >= "1880" ? day : null);

export const draftOf = (one: Partial<Row>): Draft => ({
  ReferralNum: one.ReferralNum || null,
  RefType: one.RefType ?? "RefTo",
  RefDate: real(one.RefDate),
  RefToStatus: one.RefToStatus ?? "None",
  DateProcComplete: real(one.DateProcComplete),
  // Less than 0 is none too.
  ProvNum: one.ProvNum && one.ProvNum > 0 ? one.ProvNum : null,
  Note: one.Note ?? "",
  IsTransitionOfCare: one.IsTransitionOfCare ?? false,
});

/** Who is offered as the one who refers: the user who is a provider, else the one of the last visit, else the patient's own. */
export const referring = (
  userProvNum: number | null | undefined,
  { LastVisitProvNum, PriProv }: Pick<Schemas["PatientReferrals"], "LastVisitProvNum" | "PriProv">,
): number | null => userProvNum || LastVisitProvNum || PriProv || null;

/** Another source: a doctor makes it a transition of care, but never one that is neither "to" nor "from". */
export function chooseSource(
  draft: Draft,
  source: { ReferralNum: number; IsDoctor: boolean } | undefined,
  isNew: boolean,
): Draft {
  const isTransition = draft.RefType !== "RefCustom" && (source?.IsDoctor ?? false);
  return {
    ...draft,
    ReferralNum: source?.ReferralNum ?? null,
    ...(isNew && { IsTransitionOfCare: isTransition }),
  };
}

export const faultOf = (draft: Draft, hasFault: boolean): string | undefined =>
  hasFault ? "Please fix data entry errors first." : draft.ReferralNum ? undefined : "Please select a referral first";

/** Only a referral out has somebody who refers. */
const sent = (draft: Draft): Changes => ({ ...draft, ProvNum: draft.RefType === "RefTo" ? draft.ProvNum : null });

export function changesOf(draft: Draft, now: Partial<Row>): Changes {
  const before = sent(draftOf(now));
  return Object.fromEntries(
    Object.entries(sent(draft)).filter(([name, value]) => value !== before[name as keyof Changes]),
  );
}

export const creation = (
  draft: Draft,
  PatNum: number,
  ProcNum: number | undefined,
): Operations["createRefAttach"]["Body"] => ({
  ...sent(draft),
  PatNum,
  RefType: draft.RefType,
  ReferralNum: draft.ReferralNum,
  ...(ProcNum && draft.RefType === "RefTo" && { ProcNum }),
});

/** What the measure for the summary of care asks of a referral out, or nothing. */
export function careWarning(draft: Draft, lists: Lists): string | undefined {
  if (draft.RefType !== "RefTo" || !lists.isOn("ShowFeatureEhr")) return undefined;
  const missing = [
    !draft.ProvNum && "Selected patient referral does not have a referring provider set.",
    !draft.IsTransitionOfCare && "Selected patient referral is not flagged as a transition of care.",
  ].filter(Boolean);
  if (missing.length === 0) return undefined;
  return [...missing, "It will not meet the EHR summary of care requirements.  Continue anyway?"].join("\n");
}

const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];

/** "#14-MOD Comp" */
export function procedureText(one: Procedure | undefined, lists: Lists): string {
  if (!one) return "";
  const code = lists.find("ProcedureCodes", "CodeNum", one.CodeNum);
  const numbering = numberings[Number(lists.text("UseInternationalToothNumbers"))] ?? "universal";
  const area = code?.TreatArea;
  const tooth = `#${toothShown(one.ToothNum, numbering)}-`;
  const surf = areaShown({ ...one, IsLingualClassV: false }, area, { numbering, isCanada: lists.region === "CA" });
  const place: Partial<Record<string, string>> = {
    Surf: `${tooth}${surf}`,
    Tooth: tooth,
    Quad: `${surf}-`,
    Sextant: `S${surf}-`,
    Arch: `${surf}-`,
  };
  return [place[area ?? ""], code?.AbbrDesc].filter(Boolean).join(" ");
}

/** Of one procedure, or all. The order is the API's. */
export const shownRows = (rows: readonly Row[], ProcNum: number | undefined, isAll: boolean): readonly Row[] =>
  ProcNum === undefined || isAll ? rows : rows.filter((one) => one.ProcNum === ProcNum);

/** The page that fills a form, with the referral slip for this source. The provider is the one who refers. */
export function slipAddress({
  PatNum,
  ReferralNum,
  ProvNum,
  Slip,
}: {
  PatNum: number;
  ReferralNum: number;
  ProvNum: number | null;
  /** The layout that the source has of its own. */
  Slip: number | null;
}): string {
  const layout = Slip ? { SheetDefNum: String(Slip) } : { BuiltIn: "ReferralSlip" };
  return `/forms/0?${new URLSearchParams({
    PatNum: String(PatNum),
    ...layout,
    ReferralNum: String(ReferralNum),
    ...(ProvNum && { ProvNum: String(ProvNum) }),
  })}`;
}
