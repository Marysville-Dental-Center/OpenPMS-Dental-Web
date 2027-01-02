// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's discount plan: which one, from when to when, and the two notes. Dropping it may keep the note about the patient.
import { useMemo, useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { mayHaveGone } from "../../../app/open";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk, useChoose } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { Fields, NoteField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Empty, Loading } from "../../../ui/States";
import type { OnScreen } from "../data";
import { changedBy, useDraft } from "../useDraft";
import { feeSchedule } from "../words";
import { FamilyPanel, faultText, type Given, NotNow, type OfPatient } from "./FamilyPanel";

const title = "Discount plan";

/** Asks, and drops it. What comes back is what went wrong; nothing when it is dropped; `null` when somebody thought better of it. */
export function useDropDiscountPlan(onScreen: OnScreen) {
  const confirm = useAsk();
  const choose = useChoose();
  const { save, isSaving } = useSave("dropDiscountPlanSub", { isAside: true });
  /** `sub`: as it stands on the screen. */
  const drop = async (sub: Schemas["DiscountPlanSub"], SubNote: string): Promise<string | undefined | null> => {
    const text = "The discounts of the patient's treatment planned procedures are then gone.";
    const question = { title: "Drop Discount Plan?", text };
    const hasNote = SubNote.trim() !== "";
    const answer = hasNote
      ? await choose({
          ...question,
          text: `${text} Save Subscriber Note to Commlog?`,
          choices: [
            { value: "keep", label: "Save the note and drop" },
            { value: "drop", label: "Drop without the note" },
          ],
        })
      : (await confirm({ ...question, yes: "Drop", isDanger: true }))
        ? "drop"
        : null;
    if (answer === null) return null;
    // It takes no version either: what goes is what one was asked about.
    try {
      const [stored] = (await ask("listDiscountPlanSubs", { Query: { PatNum: sub.PatNum ?? 0 } })).data.Items;
      // Gone already, by somebody else or by a try before whose answer was lost.
      if (!stored) {
        onScreen.reread();
        return undefined;
      }
      if (stored.DiscountSubNum !== sub.DiscountSubNum || versioned(stored).etag !== versioned(sub).etag) {
        onScreen.reread();
        return "Somebody else has changed this discount plan meanwhile, so nothing was dropped. Look at it, and drop it again.";
      }
    } catch (error) {
      return faultText(error);
    }
    const SaveNote = answer === "keep";
    const gone = await save(
      {
        Path: { DiscountSubNum: sub.DiscountSubNum ?? 0 },
        Body: { SaveNote, ...(SaveNote && { SubNote }) },
      },
      { screens: [onScreen.screen] },
    );
    return gone.ok ? undefined : faultText(gone.error);
  };
  return { drop, isDropping: isSaving };
}

export const DiscountPlanPanel = ({ PatNum, onClose }: OfPatient) => (
  <FamilyPanel PatNum={PatNum} title={title} onClose={onClose}>
    {(given) => {
      const isCovered = given.answer.Insurance?.some((one) => one.PatNum === PatNum && one.Items.length > 0);
      if (isCovered && !given.answer.DiscountPlanSub)
        return (
          <Panel title={title} onClose={onClose}>
            <Empty title="Cannot add discount plan when patient has insurance.">{null}</Empty>
          </Panel>
        );
      return <Loaded {...given} />;
    }}
  </FamilyPanel>
);

function Loaded(given: Given) {
  const read = useApi("listDiscountPlans", { Query: { Limit: 1000 } });
  if (read.data) return <Form {...given} plans={read.data.data.Items} />;
  return (
    <Panel title={title} onClose={given.onClose}>
      {read.isError ? <NotNow error={read.error} onRetry={() => void read.refetch()} /> : <Loading />}
    </Panel>
  );
}

interface Entry {
  DiscountPlanNum: number | null;
  DateEffective: Day | null;
  DateTerm: Day | null;
  SubNote: string;
}
const entryOf = (sub: Schemas["DiscountPlanSub"] | null | undefined): Entry => ({
  DiscountPlanNum: sub?.DiscountPlanNum ?? null,
  DateEffective: sub?.DateEffective ?? null,
  DateTerm: sub?.DateTerm ?? null,
  SubNote: sub?.SubNote ?? "",
});

const versioned = (sub: Schemas["DiscountPlanSub"] | null | undefined) => ({
  data: sub,
  etag: JSON.stringify(entryOf(sub)),
});

function Form({ answer, lists, onScreen, onClose, plans }: Given & { plans: readonly Schemas["DiscountPlan"][] }) {
  const { PatNum, DiscountPlanSub: sub } = answer;
  const { missing } = useRights();
  const mayEditPlan = missing("InsPlanEdit");
  const { save, isSaving } = useSave("saveDiscountPlanSub", { record: "the discount plan" });
  const { drop, isDropping } = useDropDiscountPlan(onScreen);
  const [first] = useState(sub?.DiscountPlanNum ?? null);
  const form = useDraft(versioned(sub), entryOf);
  const { DiscountPlanNum, DateEffective, DateTerm, SubNote } = form.draft;
  /** Of the chosen plan, once it was changed. */
  const [typedNote, setTypedNote] = useState<string | null>(null);
  /** The one that was typed over. */
  const [noteBefore, setNoteBefore] = useState("");
  const [wrong, setWrong] = useState({ from: false, to: false });
  const [fault, setFault] = useState<string | null>(null);
  const isUnsaved = form.isUnsaved || typedNote !== null || wrong.from || wrong.to;
  useUnsaved(isUnsaved);
  const change = (part: Partial<Entry>) => {
    setFault(null);
    form.setDraft((now) => ({ ...now, ...part }));
  };
  const plan = plans.find((one) => one.DiscountPlanNum === DiscountPlanNum);
  const PlanNote = plan?.PlanNote ?? "";
  const choices = useMemo(
    () =>
      plans
        .filter((one) => !one.IsHidden || one.DiscountPlanNum === first)
        .map((one) => ({ value: one.DiscountPlanNum ?? 0, text: one.Description ?? "" })),
    [plans, first],
  );
  const stop = (text: string) => {
    setFault(text);
    return false;
  };
  const store = async () => {
    if (wrong.from || wrong.to) return stop("Please fix data entry errors first.");
    if (!plan || DiscountPlanNum === null) return stop("Invalid plan. Please select another plan.");
    // The save takes no version, so it is looked here whether a colleague has changed something since the panel was opened.
    try {
      const [stored] = (await ask("listDiscountPlanSubs", { Query: { PatNum } })).data.Items;
      const newest = versioned(stored);
      const note =
        typedNote === null
          ? null
          : ((await ask("listDiscountPlans", { Query: { Limit: 1000 } })).data.Items.find(
              (one) => one.DiscountPlanNum === DiscountPlanNum,
            )?.PlanNote ?? "");
      const isStored = newest.etag === JSON.stringify(form.draft);
      if (newest.etag !== form.etag && isStored && note === typedNote) {
        // It was saved with the try before, whose answer was lost.
        onScreen.reread();
        onClose();
        return true;
      }
      if (form.now && !stored)
        return stop(
          "Somebody else took this patient off the discount plan meanwhile, so nothing was saved. Close this to see what is stored now.",
        );
      if (!form.now && stored && !isStored)
        return stop(
          "Somebody else gave this patient a discount plan meanwhile, so nothing was saved. Close this to see it.",
        );
      if (note !== null && note !== noteBefore && note !== typedNote) {
        setNoteBefore(note);
        return stop(changedBy([`Plan Note (theirs: ${note || "empty"})`]));
      }
      if (newest.etag !== form.etag && !isStored) return stop(form.goOnWith(newest));
    } catch (error) {
      return stop(faultText(error));
    }
    const saved = await save(
      {
        Body: {
          PatNum,
          DiscountPlanNum,
          DateEffective,
          DateTerm,
          SubNote,
          ...(typedNote !== null && typedNote !== PlanNote && { PlanNote: typedNote }),
        },
      },
      { screens: [onScreen.screen] },
    );
    if (!saved.ok) {
      if (mayHaveGone(saved.error)) onScreen.reread();
      return stop(faultText(saved.error));
    }
    onClose();
    return true;
  };
  /** Who leaves it after a colleague's change sees what is stored now. */
  const close = () => {
    onScreen.reread();
    onClose();
  };
  const dropIt = async () => {
    if (!sub) return;
    const trouble = await drop(form.now ?? sub, SubNote);
    if (trouble === undefined) onClose();
    else if (trouble) setFault(trouble);
  };
  const adjustment = lists.definition(plan?.DefNum)?.ItemName;
  return (
    <Panel
      title={title}
      onClose={fault === null ? onClose : close}
      onSave={store}
      isSaving={isSaving}
      isUnsaved={isUnsaved}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        sub && (
          <Button kind="danger" busy={isDropping} onPress={() => void dropIt()}>
            Drop
          </Button>
        )
      }
    >
      <PickField
        label="Discount Plan"
        value={DiscountPlanNum}
        choices={choices}
        none="Choose a plan"
        onChange={(value) => {
          change({ DiscountPlanNum: value });
          setTypedNote(null);
        }}
        required
      />
      {plan && (
        <Facts
          facts={[
            { name: "Discount Plan ID", value: String(plan.DiscountPlanNum) },
            { name: "Fee Schedule", value: feeSchedule(lists, plan.FeeSchedNum) },
            { name: "Adjustment Type", value: adjustment ?? "" },
          ]}
        />
      )}
      <Fields>
        <DateField
          label="Date Effective"
          value={DateEffective}
          onChange={(value, text) => {
            change({ DateEffective: value });
            setWrong((now) => ({ ...now, from: text !== null }));
          }}
        />
        <DateField
          label="Date Term"
          value={DateTerm}
          onChange={(value, text) => {
            change({ DateTerm: value });
            setWrong((now) => ({ ...now, to: text !== null }));
          }}
        />
      </Fields>
      <NoteField
        kind="InsPlan"
        label="Subscriber Note"
        value={SubNote}
        onChange={(value) => change({ SubNote: value })}
      />
      <NoteField
        kind="InsPlan"
        label="Plan Note"
        hint={blockedText(mayEditPlan) ?? "For everybody with this plan."}
        value={typedNote ?? PlanNote}
        readOnly={mayEditPlan.needs !== undefined || !plan}
        onChange={(value) => {
          setFault(null);
          if (typedNote === null) setNoteBefore(PlanNote);
          setTypedNote(value);
        }}
      />
    </Panel>
  );
}
