// SPDX-License-Identifier: AGPL-3.0-or-later
// The merges of what stands in the practice's lists (FormProviderMerge, FormReferralMerge, FormMedicationMerge, FormBillingTypeMerge, FormImageCatMerge,
// FormDiseaseDefMerge, FormCarrierCombine, FormEmployers).
import { type ComponentType, useMemo } from "react";
import { useApi } from "../../../app/data";
import { defsOf, type ListName, type Lists, prefOf, useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { Loading } from "../../../ui/States";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { useCan } from "../useCan";
import { Merge, useChosen } from "./Merge";
import {
  countOf,
  differing,
  foundByAbsence,
  foundByMark,
  resultOf,
  rowsNow,
  sideOf,
  useListAgain,
  useUses,
} from "./shared";

/** Draws the merge once its lists are there. */
function withLists<const Name extends ListName>(
  title: string,
  names: readonly Name[],
  Page: ComponentType<{ lists: Lists<Name> }>,
) {
  return function WithLists() {
    const { lists, error, refetch } = useLists(...names);
    if (lists) return <Page lists={lists} />;
    return <ToolsFrame title={title}>{error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}</ToolsFrame>;
  };
}

// ---- Providers ----------------------------------------------------------------------------------------------------------------------

export const Providers = withLists("Merge Providers", ["Providers"], ({ lists }) => {
  const chosen = useChosen();
  const again = useListAgain();
  const { save } = useSave("mergeProviders", { hasOwnRule: true });
  const rows = lists.Providers;
  const isGone = (one: (typeof rows)[number] | undefined) => one?.ProvStatus === "Deleted";
  const all = useMemo(
    () =>
      rows.map((one) => ({
        num: one.ProvNum,
        text: [one.Abbr, one.FName, one.LName].filter(Boolean).join(" "),
        about: [`#${one.ProvNum}`, one.ProvStatus === "Deleted" && "deleted"].filter(Boolean).join(" · "),
        isHidden: one.IsHidden,
      })),
    [rows],
  );
  const active = useMemo(
    () => all.filter((_, at) => !rows[at]?.IsHidden && rows[at]?.ProvStatus !== "Deleted"),
    [all, rows],
  );
  const find = (num: number | null) => rows.find(({ ProvNum }) => ProvNum === num);
  const nameOf = (num: number | null) => `${find(num)?.Abbr || "Provider"} (#${num})`;
  const show = (num: number) => {
    const one = find(num);
    return {
      name: nameOf(num),
      facts: [
        { name: "Full Name", value: [one?.FName, one?.LName].filter(Boolean).join(" ") },
        { name: "Abbr", value: one?.Abbr },
        { name: "NPI", value: one?.NationalProvID },
        { name: "ProvNum", value: num },
      ],
    };
  };
  const { from, into } = chosen;
  const uses = useApi(
    "countProviderUses",
    { Path: { ProvNum: from ?? 0 } },
    { isOn: from !== null, old: { types: ["patient.*", "claim.*"] } },
  );
  const counts = from === null ? undefined : uses.data?.data;
  return (
    <Merge
      title="Merge Providers"
      words={["provider", "providers"]}
      right="ProviderMerge"
      from={sideOf("Provider", all, from, chosen.setFrom, show)}
      into={sideOf("Provider", active, into, chosen.setInto, show)}
      goes="It goes into the other, and is then hidden and marked as deleted."
      moves="Patients, appointments, schedules, procedures, claims, payments, adjustments, images and the practice's default providers name the one that stays. Where both have a fee for the same code, its fee counts. Signed treatment plans and history stay as they are."
      differ={differing(find(from), find(into), [
        ["NPI", (one) => one.NationalProvID],
        ["Full Name", (one) => `${one.FName} ${one.LName}`],
      ])}
      uses={
        counts &&
        `${nameOf(from)} is the primary or secondary provider for ${countOf(counts.CountPatients, "active patient")}, and the billing or treating provider for ${countOf(counts.CountClaims, "claim")}.`
      }
      stop={from !== null && from === into ? "You must select two different providers to merge." : undefined}
      isReading={from !== null && !counts && !uses.error}
      error={counts ? null : uses.error}
      onRetry={() => void uses.refetch()}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        const saved = await save({ Body: { ProvNumFrom: from ?? 0, ProvNumInto: into ?? 0 } });
        again("Providers");
        return resultOf(saved, () => ({ text: `Providers merged: ${names.join(" into ")}.` }));
      }}
      look={async () => {
        again("Providers");
        const now = (await rowsNow("Providers")).find(({ ProvNum }) => ProvNum === from);
        return foundByMark(!now || isGone(now), isGone(find(from)), nameOf(from), "marked as deleted");
      }}
    />
  );
});

// ---- Referrals ----------------------------------------------------------------------------------------------------------------------

export const Referrals = withLists("Merge Referrals", ["Referrals"], ({ lists }) => {
  const chosen = useChosen();
  const again = useListAgain();
  const { save } = useSave("mergeReferrals", { hasOwnRule: true });
  const rows = lists.Referrals;
  const nameIn = (one: { LName: string; FName: string } | undefined) =>
    [one?.LName, one?.FName].filter(Boolean).join(", ") || "Referral";
  const all = useMemo(
    () =>
      rows.map((one) => ({
        num: one.ReferralNum,
        text: nameIn(one),
        about: [one.Title, one.City, `#${one.ReferralNum}`].filter(Boolean).join(" · "),
        isHidden: one.IsHidden,
      })),
    // biome-ignore lint/correctness/useExhaustiveDependencies: nameIn depends on nothing
    [rows, nameIn],
  );
  const find = (num: number | null) => rows.find(({ ReferralNum }) => ReferralNum === num);
  const nameOf = (num: number | null) => `${nameIn(find(num))} (#${num})`;
  const show = (num: number) => {
    const one = find(num);
    return {
      name: nameOf(num),
      facts: [
        { name: "Referral Name", value: nameIn(one) },
        { name: "Title", value: one?.Title },
        { name: "Is Person", value: one?.NotPerson ? "No" : "Yes" },
        { name: "Is Doctor", value: one?.IsDoctor ? "Yes" : "No" },
        { name: "City", value: one?.City },
        { name: "Number", value: num },
      ],
    };
  };
  const { from, into } = chosen;
  const uses = useUses("Referral", from);
  return (
    <Merge
      title="Merge Referrals"
      words={["referral", "referrals"]}
      right="ReferralMerge"
      from={sideOf("Referral", all, from, chosen.setFrom, show)}
      into={sideOf("Referral", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Claims, procedures, commlog entries and what is attached to patients name the one that stays."
      differ={differing(find(from), find(into), [
        ["Referral Name", nameIn],
        ["Title", (one) => one.Title],
        ["Is Person", (one) => one.NotPerson],
        ["Is Doctor", (one) => one.IsDoctor],
      ])}
      uses={uses.counts && `${nameOf(from)} is attached to ${countOf(uses.counts.Patients ?? 0, "patient")}.`}
      stop={from !== null && from === into ? "Cannot merge the same referral." : undefined}
      isReading={from !== null && !uses.counts && !uses.error}
      error={uses.counts ? null : uses.error}
      onRetry={uses.refetch}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        const saved = await save({ Body: { ReferralNumFrom: from ?? 0, ReferralNumInto: into ?? 0 } });
        again("Referrals");
        return resultOf(saved, () => ({ text: `Referrals merged successfully: ${names.join(" into ")}.` }));
      }}
      look={async () => {
        again("Referrals");
        return foundByAbsence(
          (await rowsNow("Referrals")).some(({ ReferralNum }) => ReferralNum === from),
          nameOf(from),
        );
      }}
    />
  );
});

// ---- Medications --------------------------------------------------------------------------------------------------------------------

export const Medications = withLists("Merge Medications", ["Medications"], ({ lists }) => {
  const chosen = useChosen();
  const again = useListAgain();
  const { save } = useSave("mergeMedications", { hasOwnRule: true });
  const rows = lists.Medications;
  const all = useMemo(() => {
    const names = new Map(rows.map((one) => [one.MedicationNum, one.MedName]));
    return rows.map((one) => ({
      num: one.MedicationNum,
      text: one.MedName,
      about: [
        one.GenericNum && one.GenericNum !== one.MedicationNum && names.get(one.GenericNum),
        `#${one.MedicationNum}`,
      ]
        .filter(Boolean)
        .join(" · "),
      isHidden: one.IsHidden,
    }));
  }, [rows]);
  const find = (num: number | null) => rows.find(({ MedicationNum }) => MedicationNum === num);
  const nameOf = (num: number | null) => `${find(num)?.MedName || "Medication"} (#${num})`;
  const show = (num: number) => {
    const one = find(num);
    const generic = find(one?.GenericNum ?? null);
    return {
      name: nameOf(num),
      facts: [
        { name: "Medication Name", value: one?.MedName },
        { name: "MedicationNum", value: num },
        { name: "GenericNum", value: one?.GenericNum && `${one.GenericNum} ${generic?.MedName ?? ""}`.trim() },
        { name: "RxCui", value: one?.RxCui || null },
      ],
    };
  };
  const { from, into } = chosen;
  const uses = useUses("Medication", from);
  const hasBrands =
    find(from)?.GenericNum === from &&
    rows.some(({ MedicationNum, GenericNum }) => GenericNum === from && MedicationNum !== from);
  return (
    <Merge
      title="Merge Medications"
      words={["medication", "medications"]}
      right="MedicationMerge"
      from={sideOf("Medication", all, from, chosen.setFrom, show)}
      into={sideOf("Medication", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Patients' medications, with the RxCui of the one that stays, allergies, education resources, prescription alerts, reminder rules and decision support name the one that stays."
      differ={differing(find(from), find(into), [
        ["Medication Name", (one) => one.MedName],
        ["GenericNum", (one) => one.GenericNum],
        ["RxCui", (one) => one.RxCui || null],
      ])}
      uses={uses.counts && `${nameOf(from)} is assigned to ${countOf(uses.counts.Patients ?? 0, "patient")}.`}
      stop={
        from !== null && from === into
          ? "You must select two different medications to merge."
          : hasBrands
            ? "The medication you are merging from is a generic medication associated with other brands. Select a different medication to merge from instead."
            : undefined
      }
      isReading={from !== null && !uses.counts && !uses.error}
      error={uses.counts ? null : uses.error}
      onRetry={uses.refetch}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        const saved = await save({ Body: { FromNum: from ?? 0, IntoNum: into ?? 0 } });
        again("Medications");
        return resultOf(saved, () => ({ text: `Medications merged: ${names.join(" into ")}.` }));
      }}
      look={async () => {
        again("Medications");
        return foundByAbsence(
          (await rowsNow("Medications")).some(({ MedicationNum }) => MedicationNum === from),
          nameOf(from),
        );
      }}
    />
  );
});

// ---- Billing types and image categories -----------------------------------------------------------------------------------------------

/** Both are definitions, and differ in little but their words. */
function ofDefinitions(kind: {
  category: "BillingTypes" | "ImageCats";
  title: string;
  words: readonly [string, string];
  /** What nobody can count beforehand. */
  things: string;
  moves: string;
  same: string;
  hasValue: boolean;
}) {
  const { category, title, words, things, moves, same, hasValue } = kind;
  return withLists(title, ["Defs", "Prefs"], ({ lists }) => {
    const chosen = useChosen();
    const again = useListAgain();
    const { save } = useSave("mergeDefinitions", { hasOwnRule: true });
    const rows = useMemo(() => defsOf(lists.Defs, category), [lists.Defs]);
    const all = useMemo(
      () =>
        rows.map(({ DefNum, ItemName, ItemValue }) => ({
          num: DefNum,
          text: ItemName,
          about: [hasValue && ItemValue, `#${DefNum}`].filter(Boolean).join(" · "),
        })),
      [rows],
    );
    const find = (num: number | null) => rows.find(({ DefNum }) => DefNum === num);
    const nameOf = (num: number | null) => `${find(num)?.ItemName || title} (#${num})`;
    const show = (num: number) => ({
      name: nameOf(num),
      facts: [
        { name: "Name", value: find(num)?.ItemName },
        ...(hasValue ? [{ name: "Item Value", value: find(num)?.ItemValue }] : []),
        { name: "DefNum", value: num },
      ],
    });
    const { from, into } = chosen;
    const keepsAttachments =
      category === "ImageCats" && from !== null && Number(prefOf(lists.Prefs, "TaskAttachmentCategory")) === from;
    return (
      <Merge
        title={title}
        words={words}
        right="DefEdit"
        from={sideOf("Name", all, from, chosen.setFrom, show)}
        into={sideOf("Name", all, into, chosen.setInto, show)}
        goes="It goes into the other and is then hidden."
        moves={moves}
        differ={hasValue ? differing(find(from), find(into), [["Item Value", (one) => one.ItemValue]]) : []}
        uses={from === null ? undefined : `How many ${things} can't be told before.`}
        notes={
          keepsAttachments
            ? [
                "The category to merge from keeps the attachments of tasks. New ones will still be stored in it, although it is hidden then. Choose another one in Setup, Manage, Tasks.",
              ]
            : []
        }
        stop={from !== null && from === into ? same : undefined}
        merge={async () => {
          const names = [nameOf(from), nameOf(into)];
          const saved = await save({
            ...(keepsAttachments && { Query: { Confirm: ["task_attachment_category" as const] } }),
            Body: { DefNumFrom: from ?? 0, DefNumInto: into ?? 0 },
          });
          again("Defs");
          return resultOf(saved, () => ({
            text: `${title.replace("Merge ", "")} merged successfully: ${names.join(" into ")}.`,
          }));
        }}
        look={async () => {
          again("Defs");
          const now = (await rowsNow("Defs")).find(({ DefNum }) => DefNum === from);
          return foundByMark(!now || now.IsHidden, false, nameOf(from), "hidden");
        }}
      />
    );
  });
}

export const BillingTypes = ofDefinitions({
  category: "BillingTypes",
  title: "Merge Billing Types",
  words: ["billing type", "billing types"],
  things: "patients have it",
  moves:
    "The patients with this billing type, the insurance plans and the settings that name it, name the one that stays.",
  same: "Cannot merge the same Billing Type. Choose another one on one of the sides.",
  hasValue: true,
});

export const ImageCategories = ofDefinitions({
  category: "ImageCats",
  title: "Merge Image Categories",
  words: ["image category", "image categories"],
  things: "images are in it",
  moves:
    "The images in it move, and what files new images there names the one that stays: letter merges, mounts, sheets, eForms, lab results, the default categories and the folders shown for claims.",
  same: "Cannot merge the same Image Category. Choose another one on one of the sides.",
  hasValue: false,
});

// ---- Problems ---------------------------------------------------------------------------------------------------------------------------

export const Problems = withLists("Merge Problems", ["DiseaseDefs"], ({ lists }) => {
  const chosen = useChosen();
  const again = useListAgain();
  const { save } = useSave("mergeDiseaseDefs", { hasOwnRule: true });
  const rows = lists.DiseaseDefs;
  const all = useMemo(
    () =>
      rows.map((one) => ({
        num: one.DiseaseDefNum,
        text: one.DiseaseName,
        about: [one.Icd10Code && `ICD-10 ${one.Icd10Code}`, `#${one.DiseaseDefNum}`].filter(Boolean).join(" · "),
        isHidden: one.IsHidden,
      })),
    [rows],
  );
  const find = (num: number | null) => rows.find(({ DiseaseDefNum }) => DiseaseDefNum === num);
  const nameOf = (num: number | null) => `${find(num)?.DiseaseName || "Problem"} (#${num})`;
  const show = (num: number) => {
    const one = find(num);
    return {
      name: nameOf(num),
      facts: [
        { name: "Problem", value: one?.DiseaseName },
        { name: "ICD-10", value: one?.Icd10Code },
        { name: "SNOMED CT", value: one?.SnomedCode },
        { name: "Hidden", value: one?.IsHidden ? "Yes" : "No" },
        { name: "Number", value: num },
      ],
    };
  };
  const { from, into } = chosen;
  return (
    <Merge
      title="Merge Problems"
      words={["problem", "problems"]}
      right="ProblemDefEdit"
      from={sideOf("Problem", all, from, chosen.setFrom, show)}
      into={sideOf("Problem", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Patients' problems, family history, prescription alerts, education resources, reminder rules and decision support name the one that stays. A patient who had both keeps both entries."
      differ={differing(find(from), find(into), [
        ["Problem", (one) => one.DiseaseName],
        ["ICD-10", (one) => one.Icd10Code],
        ["SNOMED CT", (one) => one.SnomedCode],
      ])}
      uses={from === null ? undefined : "How many patients have it can't be told before; it is said afterwards."}
      stop={from !== null && from === into ? "You must select two different problems to merge." : undefined}
      merge={async () => {
        const saved = await save({ Body: { FromNum: from ?? 0, IntoNum: into ?? 0 } });
        again("DiseaseDefs");
        return resultOf(saved, (result) => problemsDone(result));
      }}
      look={async () => {
        again("DiseaseDefs");
        return foundByAbsence(
          (await rowsNow("DiseaseDefs")).some(({ DiseaseDefNum }) => DiseaseDefNum === from),
          nameOf(from),
        );
      }}
    />
  );
});

/** What was moved, and what somebody has to look at, in the words of the window. */
export function problemsDone(result: {
  DiseaseNameKept?: string;
  DiseaseNameDiscarded?: string;
  CountProblemsMoved?: number;
  CountPatientsWithBoth?: number;
  CountSheetFieldDefsNamingDiscarded?: number;
  CountEFormFieldDefsNamingDiscarded?: number;
  IsProblemsIndicateNoneMoved?: boolean;
}): { text: string; warning: string | undefined } {
  const both = result.CountPatientsWithBoth ?? 0;
  const fields = (result.CountSheetFieldDefsNamingDiscarded ?? 0) + (result.CountEFormFieldDefsNamingDiscarded ?? 0);
  return {
    text: [
      `Problem "${result.DiseaseNameDiscarded}" was merged into "${result.DiseaseNameKept}".`,
      `Patient problems moved: ${result.CountProblemsMoved ?? 0}.`,
      result.IsProblemsIndicateNoneMoved &&
        `The problem that indicates the patient has no problems is now "${result.DiseaseNameKept}".`,
    ]
      .filter(Boolean)
      .join(" "),
    warning:
      [
        both > 0 &&
          `${countOf(both, "patient")} had both problems and now ${both === 1 ? "has" : "have"} this one twice.`,
        fields > 0 &&
          `${countOf(fields, "field")} of sheets and eForms still ${fields === 1 ? "has" : "have"} the old name and must be edited.`,
      ]
        .filter(Boolean)
        .join(" ") || undefined,
  };
}

// ---- Carriers and employers ---------------------------------------------------------------------------------------------------------------

export const Carriers = withLists("Combine Carriers", ["Carriers"], ({ lists }) => {
  const chosen = useChosen();
  const again = useListAgain();
  const { save } = useSave("combineCarriers", { hasOwnRule: true });
  const rows = lists.Carriers;
  const all = useMemo(
    () =>
      rows.map((one) => ({
        num: one.CarrierNum,
        text: one.CarrierName,
        about: [one.City, one.State, one.ElectID && `ElectID ${one.ElectID}`, `#${one.CarrierNum}`]
          .filter(Boolean)
          .join(" · "),
        isHidden: one.IsHidden,
      })),
    [rows],
  );
  const find = (num: number | null) => rows.find(({ CarrierNum }) => CarrierNum === num);
  const nameOf = (num: number | null) => `${find(num)?.CarrierName || "Carrier"} (#${num})`;
  const show = (num: number) => {
    const one = find(num);
    return {
      name: nameOf(num),
      facts: [
        { name: "Carrier Name", value: one?.CarrierName },
        { name: "Phone", value: one?.Phone },
        { name: "Address", value: [one?.Address, one?.Address2].filter(Boolean).join(", ") },
        { name: "City", value: [one?.City, one?.State, one?.Zip].filter(Boolean).join(" ") },
        { name: "ElectID", value: one?.ElectID },
        { name: "TIN", value: one?.TIN },
        { name: "Number", value: num },
      ],
    };
  };
  const { from, into } = chosen;
  const uses = useUses("Carrier", from);
  return (
    <Merge
      title="Combine Carriers"
      words={["carrier", "carriers"]}
      right="InsCarrierCombine"
      from={sideOf("Carrier", all, from, chosen.setFrom, show)}
      into={sideOf("Carrier", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Its insurance plans, and with them the claims, its history and its procedures that need a preauthorization become those of the one that stays. Nothing is estimated again."
      differ={carriersDiffer(find(from), find(into))}
      uses={uses.counts && `${nameOf(from)} has plans with ${countOf(uses.counts.Subscribers ?? 0, "subscriber")}.`}
      stop={from !== null && from === into ? "You must select two different carriers to combine." : undefined}
      isReading={from !== null && !uses.counts && !uses.error}
      error={uses.counts ? null : uses.error}
      onRetry={uses.refetch}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        const saved = await save({ Path: { CarrierNum: into ?? 0 }, Body: { CarrierNums: [from ?? 0] } });
        again("Carriers");
        return resultOf(saved, ({ PlansMoved, Refused }) => ({
          text: `Carriers combined: ${names.join(" into ")}. ${countOf(PlansMoved, "insurance plan")} moved.`,
          warning: Refused[0] && `${names[0]} could not be deleted: ${Refused[0].Reason}`,
        }));
      }}
      look={async () => {
        again("Carriers");
        return foundByAbsence(
          (await rowsNow("Carriers")).some(({ CarrierNum }) => CarrierNum === from),
          nameOf(from),
        );
      }}
    />
  );
});

type Carrier = Lists<"Carriers">["Carriers"][number];
/** A text that only the one that stays has is no difference: nothing is lost (FormCarriers.VerifyCarrierCombineData). */
export function carriersDiffer(from: Carrier | undefined, into: Carrier | undefined): readonly string[] {
  if (!from || !into) return [];
  const text = (
    name:
      | "CarrierName"
      | "Address"
      | "Address2"
      | "City"
      | "State"
      | "Zip"
      | "Phone"
      | "ElectID"
      | "TIN"
      | "CDAnetVersion",
  ) => Boolean(from[name]?.trim()) && from[name] !== into[name];
  const other = (name: keyof Carrier) => JSON.stringify(from[name] ?? null) !== JSON.stringify(into[name] ?? null);
  const found: readonly (readonly [string, boolean])[] = [
    ["Carrier Name", text("CarrierName")],
    ["Carrier Address", text("Address") || text("Address2") || text("City") || text("State") || text("Zip")],
    ["Carrier Phone", text("Phone")],
    ["Carrier ElectID", text("ElectID")],
    ["Carrier TIN", text("TIN")],
    ["Carrier CDAnet Version", text("CDAnetVersion")],
    ["Carrier Is CDA", other("IsCDA")],
    ["Canadian Network", other("CanadianNetworkNum")],
    ["Send Elect", other("NoSendElect")],
    ["Is Hidden", other("IsHidden")],
    ["Canadian Encryption Method", other("CanadianEncryptionMethod")],
    ["Canadian Supported Types", other("CanadianSupportedTypes")],
  ];
  return found.filter(([, is]) => is).map(([name]) => name);
}

export const Employers = withLists("Combine Employers", ["Employers"], ({ lists }) => {
  const chosen = useChosen();
  const again = useListAgain();
  const { save } = useSave("combineEmployers", { hasOwnRule: true });
  const asks = useCan("/employers/Combine", "AsksPermission");
  const rows = lists.Employers;
  const all = useMemo(
    () => rows.map(({ EmployerNum, EmpName }) => ({ num: EmployerNum, text: EmpName, about: `#${EmployerNum}` })),
    [rows],
  );
  const find = (num: number | null) => rows.find(({ EmployerNum }) => EmployerNum === num);
  const nameOf = (num: number | null) => `${find(num)?.EmpName || "Employer"} (#${num})`;
  const show = (num: number) => ({
    name: nameOf(num),
    facts: [
      { name: "Employer", value: find(num)?.EmpName },
      { name: "Number", value: num },
    ],
  });
  const { from, into } = chosen;
  const { counts, error, refetch } = useUses("Employer", from);
  return (
    <Merge
      title="Combine Employers"
      words={["employer", "employers"]}
      {...(asks && { right: "InsCarrierCombine" as const })}
      from={sideOf("Employer", all, from, chosen.setFrom, show)}
      into={sideOf("Employer", all, into, chosen.setInto, show)}
      goes="It goes into the other and is then deleted."
      moves="Patients and insurance plans with this employer have the one that stays."
      differ={differing(find(from), find(into), [["Employer", (one) => one.EmpName]])}
      uses={
        counts &&
        `${nameOf(from)} is the employer of ${countOf(counts.Patients ?? 0, "patient")}, and of plans with ${countOf(counts.Subscribers ?? 0, "subscriber")}.`
      }
      stop={from !== null && from === into ? "You must select two different employers to combine." : undefined}
      isReading={from !== null && !counts && !error}
      error={counts ? null : error}
      onRetry={refetch}
      merge={async () => {
        const names = [nameOf(from), nameOf(into)];
        // The first one stays.
        const saved = await save({ Body: { EmployerNums: [into ?? 0, from ?? 0] } });
        again("Employers");
        return resultOf(saved, () => ({ text: `Employers combined: ${names.join(" into ")}.` }));
      }}
      look={async () => {
        again("Employers");
        return foundByAbsence(
          (await rowsNow("Employers")).some(({ EmployerNum }) => EmployerNum === from),
          nameOf(from),
        );
      }}
    />
  );
});
