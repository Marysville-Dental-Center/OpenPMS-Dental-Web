// SPDX-License-Identifier: AGPL-3.0-or-later
// Add insurance: who the subscriber is, which of the subscriber's plans it is, how the patient is related, and which place it takes.
import { useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { mayHaveGone } from "../../../app/open";
import { elsewhere } from "../../../app/otherProgram";
import { PatientField } from "../../../app/PatientField";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { ChoiceField, Field, Fields } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { Segments } from "../../../ui/Segments";
import { Empty, Loading } from "../../../ui/States";
import { relationship } from "../coverage";
import { freshAddress } from "../plan/fresh";
import { useGoTo } from "../plan/useGoTo";
import { nameFL } from "../words";
import { FamilyPanel, faultText, type Given, NotNow, type OfPatient, type Option, Options } from "./FamilyPanel";

export const relations: readonly Schemas["Relat"][] = [
  "Self",
  "Spouse",
  "Child",
  "Employee",
  "HandicapDep",
  "SignifOther",
  "InjuredPlaintiff",
  "LifePartner",
  "Dependent",
];
export const relationChoices = relations.map((value) => ({ value, text: relationship(value) }));

const named = ["Primary", "Secondary"];
export const orderChoices = (count: number) =>
  Array.from({ length: count }, (_, at) => ({
    value: at + 1,
    text: named[at] ? `${at + 1} (${named[at]})` : `${at + 1}`,
  }));

const title = "Add insurance";

export const AddInsurance = ({ PatNum, onClose }: OfPatient) => (
  <FamilyPanel PatNum={PatNum} title={title} onClose={onClose}>
    {(given) =>
      given.lists.isFamilyElsewhere ? (
        <Panel title={title} onClose={onClose}>
          <Empty title={elsewhere}>
            <p>Insurance is not added here then.</p>
          </Empty>
        </Panel>
      ) : given.answer.DiscountPlanSub ? (
        <Panel title={title} onClose={onClose}>
          <Empty title="Cannot add insurance if patient has a discount plan.">
            <p>Drop the discount plan first.</p>
          </Empty>
        </Panel>
      ) : (
        <Form {...given} />
      )
    }
  </FamilyPanel>
);

/** The plans that somebody is the subscriber of, with the group of each. */
function usePlansOf(Subscriber: number | null) {
  const choices = useApi(
    "getInsPlansToChoose",
    { Path: { PatNum: Subscriber ?? 0 }, Query: {} },
    { isOn: Subscriber !== null },
  );
  const own = useMemo(
    () => choices.data?.data.InsSubs.filter((one) => one.Subscriber === Subscriber),
    [choices.data, Subscriber],
  );
  const PlanNums = [...new Set((own ?? []).filter((one) => !one.IsPlanGone).map((one) => one.PlanNum))];
  const plans = useApi("listInsPlans", { Query: { PlanNums, Limit: 1000 } }, { isOn: PlanNums.length > 0 });
  return { choices, own, plans: plans.data?.data.Items };
}

/** In the place of a subscription: none of the plans that are there. */
const newPlan = 0;

function Form({ answer, onScreen, onClose }: Given) {
  const { PatNum, Family, MemberFacts } = answer;
  const mine = answer.Insurance?.find((one) => one.PatNum === PatNum)?.Items ?? [];
  const patient = Family.Members.find((one) => one.PatNum === PatNum);
  const [isSelf, setSelf] = useState(true);
  const [person, setPerson] = useState<number | null>(null);
  const [other, setOther] = useState<number | null>(null);
  const [isOther, setIsOther] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const [relation, setRelation] = useState<Schemas["Relat"] | null>(null);
  const [order, setOrder] = useState(mine.length + 1);
  const [fault, setFault] = useState<string | null>(null);
  /** Added already, and nobody knows whether its relationship and order were saved: the next Save goes on with it. */
  const [begun, setBegun] = useState<{ InsSubNum: number; PlanNum: number; PatPlanNum: number; etag: string | null }>();

  const Subscriber = isSelf ? PatNum : isOther ? other : person;
  const { choices, own, plans } = usePlansOf(Subscriber);
  const add = useSave("addPatientInsurance", { record: "the insurance" });
  const finish = useSave("saveInsPlanEdit", { record: "the insurance" });
  const takeBack = useSave("cancelNewInsPlanEdit");
  const saveAsking = useSaveAsking();
  const tell = useTell();

  const { goTo, isUnsaved } = useGoTo(chosen !== null || (!isSelf && Subscriber !== null));

  const change = (what: () => void) => {
    setFault(null);
    what();
  };
  /** Another subscriber has other plans. */
  const changeSubscriber = (what: () => void) =>
    change(() => {
      what();
      setChosen(null);
    });

  const has = new Set(mine.map((one) => one.InsSub.InsSubNum));
  const options: Option<number>[] = (own ?? []).map((one) => {
    const plan = plans?.find((row) => row.PlanNum === one.PlanNum);
    const isMine = has.has(one.InsSubNum) && one.InsSubNum !== begun?.InsSubNum;
    return {
      value: one.InsSubNum,
      title: plan?.GroupName || one.CarrierName,
      about: [
        plan?.GroupName && one.CarrierName,
        plan?.GroupNum && `group ${plan.GroupNum}`,
        one.DateTerm && one.DateTerm >= "1880" && `until ${shortDate(one.DateTerm)}`,
        one.PatPlanCount === 0 && "not in use",
      ]
        .filter(Boolean)
        .join(" · "),
      why: one.IsPlanGone
        ? "Insurance plan selected no longer exists."
        : isMine
          ? "This patient already has this plan attached."
          : undefined,
    };
  });

  const stop = (text: string) => {
    setFault(text);
    return false;
  };
  const notAdded = (error: unknown) => {
    if (!mayHaveGone(error)) return stop(faultText(error));
    onScreen.reread();
    return stop(`${faultText(error)} Where it was added, it isn't complete yet: Save once more goes on with the same.`);
  };
  const save = async () => {
    if (Subscriber === null) return stop("Please pick a patient first.");
    if (chosen === null) return stop("Please select a plan first.");
    const Relationship = isSelf ? "Self" : relation;
    if (chosen === newPlan) {
      // Nothing is stored for it: the save of its page does that.
      goTo(freshAddress({ PatNum, Subscriber, Relationship, Ordinal: order }));
      return true;
    }
    if (Relationship === null) return stop("Please select a relationship first.");
    let now = begun?.InsSubNum === chosen ? begun : undefined;
    const isGoingOn = now !== undefined;
    if (!now) {
      // A colleague may have added it since the page was read, and nothing else would stop a second one.
      try {
        const { PatPlans } = (await read("getInsPlansToChoose", { Path: { PatNum }, Query: {} })).data;
        if (PatPlans.some((one) => one.InsSubNum === chosen)) {
          onScreen.reread();
          return stop("This patient already has this plan attached.");
        }
      } catch (error) {
        return stop(faultText(error));
      }
      const added = await add.save({ Body: { PatNum, Subscriber, InsSubNum: chosen } });
      if (!added.ok) return notAdded(added.error);
      const { Plan, PatPlan } = added.data;
      const numbers = { PlanNum: Plan.PlanNum ?? 0, PatPlanNum: PatPlan?.PatPlanNum ?? 0 };
      now = { InsSubNum: chosen, ...numbers, etag: added.etag };
    }
    const { PlanNum, PatPlanNum, etag } = now;
    const body = {
      PlanNum,
      PatPlanNum,
      IsNewPatPlan: true,
      PatPlan: { Relationship, Ordinal: order },
    };
    const options = { etag, screens: [onScreen.screen] };
    const { saved } = await saveAsking((Answers) => finish.save({ Body: { ...body, Answers } }, options));
    if (saved.ok) {
      const { Warnings } = saved.data;
      if (Warnings.length > 0) tell({ kind: "warning", text: Warnings.join("\n") });
      onClose();
      return true;
    }
    // It may be complete, so it is neither taken back nor added once more.
    if (isGoingOn || mayHaveGone(saved.error)) {
      setBegun(now);
      onScreen.reread();
      return isCancelled(saved.error) ? false : stop(`${faultText(saved.error)} The insurance stands on the page.`);
    }
    // Nothing half done stays: the coverage goes again, as with Cancel in the Windows app.
    const undone = await takeBack.save({ Path: { PatPlanNum }, Body: {} }, { screens: [onScreen.screen] });
    if (!undone.ok) {
      onScreen.reread();
      return stop(`The insurance was added, but not completely: look at it on the page. ${faultText(saved.error)}`);
    }
    return isCancelled(saved.error) ? false : stop(faultText(saved.error));
  };

  const merged = new Set(MemberFacts.filter((one) => one.IsMerged).map((one) => one.PatNum));
  const persons: Option<number>[] = Family.Members.filter(
    (one) => one.PatNum !== PatNum && !merged.has(one.PatNum ?? 0),
  ).map((one) => ({
    value: one.PatNum ?? 0,
    title: nameFL(one),
    about: [one.PatNum === Family.Guarantor && "Guarantor", one.PatStatus, one.Birthdate && shortDate(one.Birthdate)]
      .filter(Boolean)
      .join(" · "),
  }));
  const subscriberName =
    Subscriber === null
      ? ""
      : nameFL(Family.Members.find((one) => one.PatNum === Subscriber) ?? own?.[0]?.SubscriberName ?? {});

  return (
    <Panel
      title={title}
      onClose={onClose}
      onSave={save}
      isSaving={add.isSaving || finish.isSaving || takeBack.isSaving}
      isUnsaved={isUnsaved}
      message={fault && <Bar kind="danger">{fault}</Bar>}
    >
      <Field label="Is this patient the subscriber?">
        {() => (
          <Segments
            label="Is this patient the subscriber?"
            value={isSelf ? "yes" : "no"}
            segments={[
              { value: "yes", text: `Yes, ${nameFL(patient ?? {})}` },
              { value: "no", text: "No" },
            ]}
            onChange={(value) => changeSubscriber(() => setSelf(value === "yes"))}
          />
        )}
      </Field>
      {!isSelf && !isOther && persons.length > 0 && (
        <Options
          label="Subscriber"
          value={person}
          options={persons}
          onChange={(value) => changeSubscriber(() => setPerson(value))}
        />
      )}
      {!isSelf &&
        (isOther || persons.length === 0 ? (
          <PatientField
            label="Subscriber"
            value={other}
            onChange={(value) => {
              changeSubscriber(() => setOther(value));
              setIsOther(true);
            }}
          />
        ) : (
          <div>
            <Button kind="subtle" onPress={() => changeSubscriber(() => setIsOther(true))}>
              More patients
            </Button>
          </div>
        ))}
      {Subscriber !== null &&
        (choices.isError ? (
          <NotNow error={choices.error} onRetry={() => void choices.refetch()} />
        ) : own ? (
          <Options
            label={`Plan of ${subscriberName || "the subscriber"}`}
            value={chosen}
            options={[...options, { value: newPlan, title: "New plan", about: "Its page opens, to be filled in." }]}
            onChange={(value) => change(() => setChosen(value))}
          />
        ) : (
          <Loading />
        ))}
      <Fields>
        {!isSelf && (
          <ChoiceField
            label="Rel'ship to Sub"
            value={relation}
            choices={relationChoices.filter((one) => one.value !== "Self")}
            onChange={(value) => change(() => setRelation(value))}
            required
          />
        )}
        <ChoiceField
          label="Order"
          value={order}
          choices={orderChoices(mine.length + 1)}
          onChange={(value) => change(() => setOrder(value))}
        />
      </Fields>
    </Panel>
  );
}
