// SPDX-License-Identifier: AGPL-3.0-or-later
// After a family has joined a super family: the plan of the super family's guarantor for its patients, and the subscriber IDs that are missing.
import { useRef, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { mayHaveGone } from "../../../app/open";
import { useUnsaved } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import type { OnScreen } from "../data";
import { Cancel, faultText, useLeave } from "../insurance/FamilyPanel";
import type { Lists } from "../lists";
import { isFinished, noteDoubt, noteMade } from "../plan/opened";
import { useTakeBack } from "../plan/useTakeBack";
import { changedBy } from "../useDraft";
import { nameFL } from "../words";

const title = "Insurance of the super family";

/** A family that has just joined. */
export interface Joined {
  Guarantor: number;
  name: string;
}
export interface Offer {
  families: readonly Joined[];
  PlanNum: number;
  /** As "Sample PPO of Anna Sample". */
  plan: string;
}

/** What to offer: the primary plan of the super family's head, where the head is its subscriber and the practice wants to be asked. */
export async function offerFor(
  head: number | null | undefined,
  families: readonly Joined[],
  lists: Lists,
): Promise<Offer | null> {
  if (!head || families.length === 0 || !lists.isOn("SuperFamNewPatAddIns")) return null;
  const { data } = await read("getPatientInsuranceSummary", { Query: { PatNum: head } });
  const [primary] = data.Items;
  if (!primary || primary.InsSub.Subscriber !== head) return null;
  const { PlanNum = 0, GroupName } = primary.InsPlan;
  const name = GroupName || primary.Carrier?.CarrierName || "The plan";
  return { families, PlanNum, plan: primary.SubscriberName ? `${name} of ${primary.SubscriberName}` : name };
}

interface Needing {
  PatPlanNum: number;
  name: string;
}

export function SuperInsurance({
  offer: { families, PlanNum, plan },
  onScreen,
  onClose,
}: {
  offer: Offer;
  onScreen: OnScreen;
  onClose: () => void;
}) {
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const [needing, setNeeding] = useState<readonly Needing[] | null>(null);
  /** The families that have it by now, when it went wrong with a later one. */
  const [done, setDone] = useState<readonly number[]>([]);
  const [fault, setFault] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);
  const add = useSave("addSuperFamilyInsurance", { record: "the insurance" });
  const tell = useTell();
  const screens = [onScreen.screen];

  const act = async () => {
    setBusy(true);
    setFault(null);
    const without: Needing[] = [];
    const finished = [...done];
    let count = 0;
    try {
      for (const { Guarantor } of families.filter((one) => !left.has(one.Guarantor) && !done.includes(one.Guarantor))) {
        // The names first: once the insurance is there, its IDs must be asked for.
        const { Members } = (await read("getPatientFamily", { Path: { PatNum: Guarantor } })).data;
        const added = await add.save({ Body: { Guarantor } }, { screens });
        if (!added.ok) throw added.error;
        finished.push(Guarantor);
        count += added.data.Added.length;
        for (const { PatNum, PatPlanNum } of added.data.Added) {
          if (!added.data.PatNumsNeedingID.includes(PatNum)) continue;
          noteMade(PatPlanNum, { isNewPlan: false });
          without.push({ PatPlanNum, name: nameFL(Members.find((one) => one.PatNum === PatNum) ?? {}) });
        }
      }
    } catch (error) {
      setFault(faultText(error));
      setDone(finished);
      setBusy(false);
      // Who has it already and needs an ID is asked for that first; the rest can be added on their own page.
      if (without.length > 0) setNeeding(without);
      return;
    }
    setBusy(false);
    if (without.length > 0) return setNeeding(without);
    onClose();
    tell(
      count > 0
        ? { kind: "done", text: `The plan was added to ${count === 1 ? "one patient" : `${count} patients`}.` }
        : { kind: "info", text: "Nobody needed the plan: these patients are covered by it already." },
    );
  };
  if (needing) return <Identify {...{ needing, PlanNum, plan, onScreen, onClose }} trouble={fault} />;
  return (
    <Panel
      title={title}
      onClose={onClose}
      isSaving={isBusy}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isBusy}
            onPress={() => {
              if (left.size < families.length) void act();
              else onClose();
            }}
          >
            Add the plan
          </Button>
          <Button onPress={onClose}>No</Button>
        </>
      }
    >
      <p>
        Would you like to add the super family guarantor's primary insurance plan to the patients in{" "}
        {families.length === 1 ? "this family" : "these families"}?
      </p>
      <p>{plan}</p>
      {families.length > 1 && (
        <Section title="Families">
          {families.map(({ Guarantor, name }) => (
            <CheckField
              key={Guarantor}
              label={name}
              readOnly={done.includes(Guarantor)}
              checked={!left.has(Guarantor)}
              onChange={(isIn) =>
                setLeft((now) => {
                  const next = new Set(now);
                  if (isIn) next.delete(Guarantor);
                  else next.add(Guarantor);
                  return next;
                })
              }
            />
          ))}
        </Section>
      )}
    </Panel>
  );
}

/** Everybody is the subscriber of their own coverage. Who gets no ID loses it again, as with Cancel in the Windows app. */
function Identify({
  needing,
  PlanNum,
  plan,
  onScreen,
  onClose,
  trouble,
}: {
  needing: readonly Needing[];
  PlanNum: number;
  plan: string;
  onScreen: OnScreen;
  onClose: () => void;
  trouble: string | null;
}) {
  const [typed, setTyped] = useState<Readonly<Record<number, string>>>({});
  const [saved, setSaved] = useState<readonly number[]>([]);
  const [fault, setFault] = useState(trouble);
  const [isBusy, setBusy] = useState(false);
  const finish = useSave("saveInsPlanEdit", { record: "the insurance" });
  const saveAsking = useSaveAsking();
  const tell = useTell();
  const versions = useRef(new Map<number, string | null>());
  /** The IDs of somebody else that were named. */
  const told = useRef(new Map<number, string>());
  useUnsaved(needing.some((one) => typed[one.PatPlanNum]) && !isBusy);

  const act = async () => {
    const all = needing.filter((one) => typed[one.PatPlanNum]?.trim() && !saved.includes(one.PatPlanNum));
    if (all.length === 0 && saved.length === 0) return setFault("Enter at least one Subscriber ID.");
    setBusy(true);
    setFault(null);
    const warnings: string[] = [];
    for (const { PatPlanNum, name } of all) {
      const kept = await saveOne({ PatPlanNum, name }, typed[PatPlanNum]?.trim() ?? "");
      if ("error" in kept) {
        setBusy(false);
        return setFault(kept.error);
      }
      isFinished(PatPlanNum);
      setSaved((now) => [...now, PatPlanNum]);
      warnings.push(...kept.Warnings);
    }
    onClose();
    if (warnings.length > 0) tell({ kind: "warning", text: warnings.join("\n") });
    else tell({ kind: "done", text: "The plan was added." });
  };
  const saveOne = async (
    { PatPlanNum, name }: Needing,
    SubscriberID: string,
  ): Promise<Pick<Schemas["InsPlanEditSaved"], "Warnings"> | { error: string | null }> => {
    try {
      // The same version again after a lost answer, or it would be another save.
      let etag = versions.current.get(PatPlanNum);
      if (etag === undefined) {
        const newest = await read("getInsPlanEdit", { Path: { PlanNum }, Query: { PatPlanNum } });
        // It began without one. Who was faster is named, before one's own takes its place.
        const theirs = newest.data.InsSub?.SubscriberID ?? "";
        if (theirs && theirs !== SubscriberID && theirs !== told.current.get(PatPlanNum)) {
          told.current.set(PatPlanNum, theirs);
          return { error: `${name}: ${changedBy([`Subscriber ID (theirs: ${theirs})`])}` };
        }
        etag = newest.etag;
      }
      const body = { PlanNum, PatPlanNum, IsNewPatPlan: true, CoverageLogged: true, InsSub: { SubscriberID } };
      const { saved } = await saveAsking((Answers) =>
        finish.save({ Body: { ...body, Answers } }, { etag, screens: [onScreen.screen] }),
      );
      if (saved.ok) return saved.data;
      if (mayHaveGone(saved.error)) {
        noteDoubt(PatPlanNum);
        versions.current.set(PatPlanNum, etag);
      } else versions.current.delete(PatPlanNum);
      // No to a question: nothing is wrong, and the form stays as it is.
      return { error: isCancelled(saved.error) ? null : `${name}: ${faultText(saved.error)}` };
    } catch (error) {
      return { error: `${name}: ${faultText(error)}` };
    }
  };
  return (
    <Panel
      title={title}
      about={plan}
      onClose={useLeave(onClose)}
      isSaving={isBusy}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <>
          <Button kind="primary" busy={isBusy} onPress={() => void act()}>
            Save
          </Button>
          <Cancel onClose={onClose} />
        </>
      }
    >
      <p>Enter the Subscriber IDs. Where one stays empty, that patient doesn't get the plan.</p>
      {needing.map((one) => (
        <OneID
          key={one.PatPlanNum}
          {...one}
          isSaved={saved.includes(one.PatPlanNum)}
          value={typed[one.PatPlanNum] ?? ""}
          onChange={(value) => {
            setFault(null);
            setTyped((now) => ({ ...now, [one.PatPlanNum]: value }));
          }}
        />
      ))}
    </Panel>
  );
}

function OneID({
  PatPlanNum,
  name,
  value,
  isSaved,
  onChange,
}: Needing & { value: string; isSaved: boolean; onChange: (value: string) => void }) {
  useTakeBack(PatPlanNum, `${name} got no Subscriber ID, and so not the plan either.`);
  return (
    <TextField
      label={`Subscriber ID of ${name}`}
      readOnly={isSaved}
      hint={isSaved ? "Saved" : undefined}
      value={value}
      onChange={onChange}
    />
  );
}
