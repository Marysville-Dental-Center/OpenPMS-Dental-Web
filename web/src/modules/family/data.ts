// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page reads: the lists of the practice, and the family of one patient in one answer.
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import type { Screen } from "../../app/saving";
import { type Lists, useFamilyLists } from "./lists";
import { useLock } from "./lock";

type Part = Schemas["FamilyModulePart"];

/** Only what the practice shows is asked for. */
export function partsFor(lists: Lists): Part[] {
  const fields = new Set(lists.fields("PatientInformation").map((field) => field.InternalName));
  const byField: readonly [string, Part][] = [
    ["DischargeDate", "Discharge"],
    ["Guardians", "Guardians"],
    ["Pat Restrictions", "PatRestrictions"],
    ["Payor Types", "PayorType"],
    ["ResponsParty", "ResponsParty"],
  ];
  const parts: readonly (Part | false)[] = [
    "PatientNote",
    "Recalls",
    "PatFields",
    "PopUps",
    "Insurance",
    "Benefits",
    "DiscountPlan",
    // They have a section of their own, whatever the display fields are.
    "Referrals",
    !lists.isOn("EasyHideInsurance") && "InsHistory",
    !lists.isOn("EasyHideInsurance") && "InsPendings",
    lists.hasPictures && "Picture",
    lists.isOn("ShowFeatureSuperfamilies") && "SuperFamily",
    lists.isOn("ShowFeaturePatientClone") && "Clones",
    ...byField.map(([field, part]) => fields.has(field) && part),
  ];
  return parts.filter((part) => part !== false);
}

const pause = 10_000;
/** After so many it waits for somebody, so that a page nobody looks at doesn't keep the session alive for ever. */
const most = 30;

interface Query {
  error: unknown;
  isSuccess: boolean;
  refetch: () => unknown;
}

/**
 * What went wrong, until there is an answer again. Without one it asks by itself for a while; an answer that says no (4xx) stays what it is.
 */
function useTrouble({ error: now, isSuccess, refetch }: Query) {
  const [trouble, setTrouble] = useState<{ error: unknown; count: number } | null>(null);
  useEffect(() => {
    if (now) setTrouble((before) => ({ error: now, count: (before?.count ?? 0) + 1 }));
    else if (isSuccess) setTrouble(null);
  }, [now, isSuccess]);

  const isFinal = trouble?.error instanceof ApiError && trouble.error.status < 500;
  const isTrying = trouble !== null && !isFinal && trouble.count <= most;
  const ask = useRef(refetch);
  useEffect(() => {
    ask.current = refetch;
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: each failure begins another pause
  useEffect(() => {
    if (!isTrying) return;
    const timer = setTimeout(() => void ask.current(), pause);
    return () => clearTimeout(timer);
  }, [isTrying, trouble]);
  const again = () => {
    setTrouble((before) => before && { ...before, count: 0 });
    void refetch();
  };
  return trouble && { error: trouble.error, isTrying, again };
}

export type Trouble = NonNullable<ReturnType<typeof useTrouble>>;

export interface OnScreen {
  screen: Screen<"getFamilyModule">;
  reread: () => void;
}

/** `isBeside`: for a panel beside a page of the patient, which is no second opening for the audit trail. */
export function useFamily(PatNum: number, { isBeside = false } = {}) {
  const reference = useFamilyLists();
  const { lists } = reference;
  const lock = useLock("FamilyModule");
  // Whose changes concern this page is known with the first answer. Before, any does.
  const [covers, setCovers] = useState<readonly number[]>();
  const inputs = useMemo(() => ({ Path: { PatNum }, Query: { Parts: lists ? partsFor(lists) : [] } }), [PatNum, lists]);
  const module = useApi("getFamilyModule", inputs, {
    isOn: lists !== undefined && lock === "",
    ...(!isBeside && { opens: PatNum }),
    ...(covers && { shown: { PatNums: covers } }),
  });
  const answer = module.data?.data;
  useEffect(() => setCovers(answer?.Covers), [answer]);
  const ofLists = useTrouble(reference);
  const ofModule = useTrouble(module);
  const { refetch } = module;
  /** For what is saved on the page: the save's answer brings the page as it is then. */
  const onScreen = useMemo<OnScreen>(
    () => ({ screen: { name: "getFamilyModule", inputs }, reread: () => void refetch() }),
    [inputs, refetch],
  );
  return { lists, answer, lock, trouble: ofLists ?? ofModule, onScreen };
}
