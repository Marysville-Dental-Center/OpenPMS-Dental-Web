// SPDX-License-Identifier: AGPL-3.0-or-later
// Which labels a patient can have, and the referrals to whom one writes. After FormOpenDental (menuLabel) and LabelSingle of the Windows app.
import type { Operations, Schemas } from "../../api/types";
import type { BuiltIn, Fill, Of } from "../../app/letters/layouts";
import { type Lists, prefOf } from "../../app/lists";

// ---- Referrals and carriers ------------------------------------------------------------------------------------------------------------

export interface Referral {
  key: string;
  ReferralNum: number;
  /** "Dan Pattern" */
  name: string;
  /** "Referred from", "Referred to" */
  how: string;
}
type Attached = Operations["getPatientReferrals"]["Answer"]["RefAttaches"][number];
/** Each of them, as the old menu has them: one that is attached twice stands there twice, with what it is. */
export function referralsOf(attached: readonly Attached[], Referrals: Lists<"Referrals">["Referrals"]): Referral[] {
  const words = { RefFrom: "Referred from", RefTo: "Referred to", RefCustom: "Referral" } as const;
  return attached.flatMap(({ RefAttachNum, ReferralNum, RefType = "RefFrom" }) => {
    const one = Referrals.find((each) => each.ReferralNum === ReferralNum);
    if (!one) return [];
    const name = [one.FName, one.MName, one.LName].filter(Boolean).join(" ");
    return [
      {
        key: `referral ${RefAttachNum}`,
        ReferralNum: one.ReferralNum,
        name: [name, one.Title].filter(Boolean).join(", "),
        how: words[RefType],
      },
    ];
  });
}

// ---- Labels ----------------------------------------------------------------------------------------------------------------------------

export interface Label {
  key: string;
  name: string;
  about: string;
  fill: Fill;
  /** For the audit trail: the layout's number, or its name. */
  log: { SheetDefNum: number } | { Name: string };
  /** It is about the patient, and not about a carrier or a referral. */
  isOfPatient: boolean;
}
const builtIn = (BuiltIn: BuiltIn, Name: string) => ({ of: { BuiltIn }, log: { Name } });

/** First what the button Label printed, then the entries of its menu. */
export function labelsFor(
  { PatNum, name }: { PatNum: number; name: string },
  lists: Lists<"Prefs" | "SheetDefs">,
  carriers: readonly { CarrierNum: number; CarrierName: string }[],
  referrals: readonly Referral[],
): readonly Label[] {
  const { Prefs, SheetDefs } = lists;
  const ofKind = (type: Schemas["SheetTypeEnum"]) => SheetDefs.filter((def) => def.SheetType === type);
  const ofPatient = (title: string, { of, log }: { of: Of; log: Label["log"] }): Label => ({
    key: `patient ${title}`,
    name: title,
    about: name,
    fill: { ...of, PatNum },
    log,
    isOfPatient: true,
  });
  const layout = ({ SheetDefNum }: { SheetDefNum: number }) => ({ of: { SheetDefNum }, log: { SheetDefNum } });
  const all = ofKind("LabelPatient");
  const chosen = all.find((def) => def.SheetDefNum === Number(prefOf(Prefs, "LabelPatientDefaultSheetDefNum")));
  const first = chosen
    ? ofPatient(chosen.Description, layout(chosen))
    : ofPatient("FName LName, Address", builtIn("LabelPatientMail", "Label Patient Mail"));
  const others =
    all.length > 0
      ? all.filter((def) => def !== chosen).map((def) => ofPatient(def.Description, layout(def)))
      : [
          ofPatient("LName, FName, Address", builtIn("LabelPatientLFAddress", "Label PatientLFAddress")),
          ofPatient("Name, PatNum", builtIn("LabelPatientLFPatNum", "Label PatientLFPatNum")),
          ofPatient("Radiograph", builtIn("LabelPatientRadiograph", "Label Patient Radiograph")),
        ];
  const [ofCarrier] = ofKind("LabelCarrier");
  const [ofReferral] = ofKind("LabelReferral");
  const carrier = ofCarrier ? layout(ofCarrier) : builtIn("LabelCarrier", "Label Carrier");
  const referral = ofReferral ? layout(ofReferral) : builtIn("LabelReferral", "Label Referral");
  const eachOnce = [...new Map(carriers.map((one) => [one.CarrierNum, one])).values()];
  return [
    first,
    ...others,
    ...eachOnce.map(({ CarrierNum, CarrierName }) => ({
      key: `carrier ${CarrierNum}`,
      name: CarrierName,
      about: "Insurance",
      fill: { ...carrier.of, CarrierNum },
      log: carrier.log,
      isOfPatient: false,
    })),
    ...referrals.map((one) => ({
      key: one.key,
      name: one.name,
      about: one.how,
      fill: { ...referral.of, ReferralNum: one.ReferralNum },
      log: referral.log,
      isOfPatient: false,
    })),
  ];
}
