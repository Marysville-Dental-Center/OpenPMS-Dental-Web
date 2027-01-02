// SPDX-License-Identifier: AGPL-3.0-or-later
// Pending insurance: what the patient entered, at the left; what it becomes, at the right.
import { useMemo, useState } from "react";
import { ApiError, ask as readNow } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { PatientField } from "../../../app/PatientField";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { Empty, Loading } from "../../../ui/States";
import { planAddress } from "../plan/opened";
import { useGoTo } from "../plan/useGoTo";
import { isChanged, useDraft } from "../useDraft";
import { nameFL, personOf } from "../words";
import { orderChoices, relationChoices } from "./AddInsurance";
import {
  Cancel,
  FamilyPanel,
  faultText,
  type Given,
  NotNow,
  type OfPatient,
  type Option,
  Options,
} from "./FamilyPanel";
import styles from "./Insurance.module.css";
import {
  carriersLike,
  changesOf,
  convertedText,
  type Entry,
  entryOf,
  faultOf,
  plansLike,
  sameInsurance,
  tidy,
} from "./pending";

const title = "Pending insurance";
const goneText = "This pending insurance was already converted or deleted by another user.";
const isGone = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.code === "gone");
const most = 9;

type Props = OfPatient & { InsPendingNum: number };

export const PendingPanel = ({ PatNum, InsPendingNum, onClose }: Props) => (
  <FamilyPanel PatNum={PatNum} title={title} onClose={onClose}>
    {(given) => <Loaded {...given} InsPendingNum={InsPendingNum} />}
  </FamilyPanel>
);

interface LoadedProps extends Given {
  InsPendingNum: number;
}

function Loaded(props: LoadedProps) {
  const { InsPendingNum, onClose } = props;
  const read = useApi("getInsPending", { Path: { InsPendingNum } });
  const { lists, error, refetch } = useLists("Carriers", "Employers");
  if (isGone(read.error))
    return (
      <Panel title={title} onClose={onClose}>
        <Empty title={goneText}>{null}</Empty>
      </Panel>
    );
  if (read.data && lists)
    return (
      <Form
        {...props}
        read={read.data}
        carriers={lists.Carriers}
        employers={lists.Employers}
        newest={async () => (await read.refetch()).data}
      />
    );
  const trouble = read.error ?? error;
  return (
    <Panel title={title} isWide onClose={onClose}>
      {trouble ? (
        <NotNow
          error={trouble}
          onRetry={() => {
            void read.refetch();
            refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

type Rows = NonNullable<ReturnType<typeof useLists<"Carriers" | "Employers">>["lists"]>;

interface Stored {
  data: Schemas["InsPending"];
  etag: string | null;
}

interface FormProps extends LoadedProps {
  read: Stored;
  carriers: Rows["Carriers"];
  employers: Rows["Employers"];
  newest: () => Promise<Stored | undefined>;
}

function Form(props: FormProps) {
  const { answer, onScreen, onClose, InsPendingNum, read, carriers, employers, newest } = props;
  const { PatNum } = answer;
  const { missing } = useRights();
  const needs = missing("InsPlanEdit");
  const creating = missing("CarrierCreate");
  const mayCreate = blockedText(creating) === undefined;
  const ask = useAsk();
  const tell = useTell();
  const store = useSave("updateInsPending");
  const convert = useSave("convertInsPending");
  const remove = useSave("deleteInsPending");

  const form = useDraft(read, entryOf);
  const { now, draft: entry, setDraft: setEntry, isUnsaved } = form;
  const [fault, setFault] = useState<string | null>(null);
  const change = (part: Partial<Entry>) => {
    setFault(null);
    setEntry((all) => ({ ...all, ...part }));
  };

  // What it becomes. Until somebody chooses, it is the best match.
  const found = useMemo(() => carriersLike(entry.CarrierName, carriers), [entry.CarrierName, carriers]);
  const [pickedCarrier, setPickedCarrier] = useState<number | null>(null);
  const exact = found.find((one) => one.isExact)?.carrier.CarrierNum;
  const isOffered = (CarrierNum: number) =>
    CarrierNum === 0 ? mayCreate : found.some((one) => one.carrier.CarrierNum === CarrierNum);
  const CarrierNum =
    pickedCarrier !== null && isOffered(pickedCarrier) ? pickedCarrier : (exact ?? (mayCreate ? 0 : null));
  const all = useApi("listInsPlans", { Query: { CarrierNum: CarrierNum ?? 0, Limit: 1000 } }, { isOn: !!CarrierNum });
  const plansOfCarrier = useMemo(() => (CarrierNum ? (all.data?.data.Items ?? []) : []), [all.data, CarrierNum]);
  const [showsAll, setShowsAll] = useState(false);
  const plans = showsAll ? plansOfCarrier : plansLike(entry, plansOfCarrier, employers);
  const [pickedPlan, setPickedPlan] = useState<number | null>(null);
  const isPlanOffered = pickedPlan === 0 || plans.some((one) => one.PlanNum === pickedPlan);
  const PlanNum = pickedPlan !== null && isPlanOffered ? pickedPlan : (plans[0]?.PlanNum ?? 0);
  // Choosing a plan before the plans are there would choose "New plan" without a look at the others.
  const isWaiting = !!CarrierNum && !all.data;

  const subscriptions = useApi(
    "listInsSubs",
    { Query: { Subscriber: entry.PatNumSubscriber ?? 0, Limit: 1000 } },
    { isOn: entry.PatNumSubscriber !== null },
  );
  const subscription = PlanNum
    ? subscriptions.data?.data.Items.find((one) => one.PlanNum === PlanNum && one.Subscriber === entry.PatNumSubscriber)
    : undefined;

  const count = answer.Insurance?.find((one) => one.PatNum === PatNum)?.Items.length ?? 0;
  const [pickedOrder, setPickedOrder] = useState<number | null>(null);
  const order = Math.min(most, pickedOrder ?? (entry.Ordinal || count + 1));

  const family = useApi("getInsPlansToChoose", { Path: { PatNum }, Query: { ForForm: true } });
  const others = sameInsurance(now, family.data?.data.InsPendings ?? []);
  const [left, setLeft] = useState<ReadonlySet<number>>(new Set());
  const isPicked = [pickedCarrier, pickedPlan, pickedOrder].some((one) => one !== null) || left.size > 0;
  const { goTo, isUnsaved: asksToLeave } = useGoTo(isUnsaved || isPicked);

  const check = (text: string | undefined): boolean => {
    setFault(text ?? null);
    return text === undefined;
  };
  const failed = (error: unknown) => {
    setFault(isGone(error) ? goneText : faultText(error));
    onScreen.reread();
    return false;
  };
  const save = async (): Promise<boolean> => {
    if (!check(faultOf(entry, PatNum))) return false;
    if (!isUnsaved) return true;
    const options = { etag: form.etag, screens: [onScreen.screen] };
    const saved = await store.save({ Path: { InsPendingNum }, Body: changesOf(entry, entryOf(now)) }, options);
    if (saved.ok) {
      form.begin(saved);
      return true;
    }
    const newer = isChanged(saved.error) ? await newest() : undefined;
    if (!newer) return failed(saved.error);
    setFault(form.goOnWith(newer));
    return false;
  };
  const saveOnly = async () => {
    if (await save()) onClose();
  };
  const convertNow = async () => {
    const isChosen = CarrierNum !== null && (CarrierNum !== 0 || mayCreate);
    const choose = mayCreate
      ? "Please pick a carrier and a plan, or the New rows."
      : "Please pick an existing carrier and a plan, or the New plan row. Creating a carrier needs the Carrier Create permission.";
    if (!check(faultOf(entry, PatNum) ?? (isChosen ? undefined : choose))) return;
    if (!(await save())) return;
    // The conversion names no version: what a colleague has changed since is looked at first.
    if (!isUnsaved) {
      try {
        const stored = await readNow("getInsPending", { Path: { InsPendingNum } });
        if (JSON.stringify(entryOf(stored.data)) !== JSON.stringify(entryOf(now))) {
          setFault(form.goOnWith(stored));
          return;
        }
      } catch (error) {
        failed(error);
        return;
      }
    }
    const done = await convert.save(
      {
        Path: { InsPendingNum },
        Body: {
          CarrierNum: CarrierNum ?? 0,
          PlanNum: CarrierNum ? PlanNum : 0,
          Ordinal: order,
          AlsoInsPendingNums: others.map((one) => one.InsPendingNum).filter((one) => !left.has(one)),
        },
      },
      { screens: [onScreen.screen] },
    );
    if (!done.ok) {
      failed(done.error);
      return;
    }
    tell({ kind: "done", text: convertedText(done.data) });
    const { IsPlanCreated, PlanNum: made, PatPlanNums, InsSubNum } = done.data;
    const review = {
      title: "Converted to insurance",
      text: "Open the new insurance plan to review it?",
      yes: "Open plan",
    };
    if (IsPlanCreated && (await ask({ ...review, no: "Not now" })))
      goTo(planAddress(made, { PatPlanNum: PatPlanNums[0] ?? null, InsSubNum }));
    else onClose();
  };
  const deleteNow = async () => {
    const question = { title: "Delete this pending insurance?", text: "What the patient entered is then gone." };
    if (!(await ask({ ...question, yes: "Delete", isDanger: true }))) return;
    const gone = await remove.save({ Path: { InsPendingNum } }, { etag: form.etag, screens: [onScreen.screen] });
    if (gone.ok) onClose();
    else failed(gone.error);
  };

  const carrierOptions: Option<number>[] = [
    ...found.map(({ carrier, isExact }) => ({
      value: carrier.CarrierNum,
      title: carrier.CarrierName,
      about: [isExact ? "Same name" : "Similar name", carrier.Phone, carrier.ElectID && `ID ${carrier.ElectID}`]
        .filter(Boolean)
        .join(" · "),
    })),
    {
      value: 0,
      title: "New carrier",
      about: entry.CarrierName.trim(),
      why: blockedText(creating),
    },
  ];
  const planOptions: Option<number>[] = [
    ...plans.map((one) => ({
      value: one.PlanNum ?? 0,
      title: one.GroupName || "No group name",
      about: [
        one.GroupNum && `group ${one.GroupNum}`,
        employers.find((row) => row.EmployerNum === one.EmployerNum)?.EmpName,
        one.IsHidden && "hidden",
      ]
        .filter(Boolean)
        .join(" · "),
    })),
    { value: 0, title: "New plan", about: [entry.GroupName, entry.GroupNum].filter(Boolean).join(" · ") },
  ];
  const isBusy = store.isSaving || convert.isSaving || remove.isSaving;
  const text = (label: string, name: keyof Entry) => (
    <TextField
      label={label}
      value={String(entry[name] ?? "")}
      readOnly={needs.needs !== undefined}
      onChange={(value) => change({ [name]: value })}
    />
  );
  return (
    <Panel
      title={title}
      isWide
      onClose={onClose}
      isUnsaved={asksToLeave}
      message={fault && <Bar kind="danger">{fault}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isBusy}
            onPress={() => void convertNow()}
            {...needs}
            {...(isWaiting && { why: "The carrier's plans are not here yet." })}
          >
            Convert
          </Button>
          <Button busy={isBusy} onPress={() => void saveOnly()} {...needs}>
            Save changes
          </Button>
          <Cancel onClose={onClose} />
          <Button kind="danger" icon="delete" busy={isBusy} onPress={() => void deleteNow()} {...needs}>
            Delete
          </Button>
        </>
      }
    >
      <p className={styles.quiet}>
        Pending insurance is not used for estimates or claims. Fix anything the patient mistyped, then convert it to a
        real plan.
      </p>
      <div className={styles.halves}>
        <div>
          <Section title="Entered by the patient">
            <PatientField
              label="Subscriber"
              value={entry.PatNumSubscriber}
              onChange={(PatNumSubscriber) => change({ PatNumSubscriber })}
            />
            <Fields>
              <ChoiceField
                label="Rel'ship to Sub"
                value={entry.Relationship}
                choices={relationChoices}
                onChange={(Relationship) => change({ Relationship })}
              />
              {text("Subscriber ID", "SubscriberID")}
              {text("Carrier", "CarrierName")}
              {text("Phone", "Phone")}
              {text("Group Name", "GroupName")}
              {text("Group Number", "GroupNum")}
              {text("Employer", "Employer")}
              <ChoiceField
                label="Wanted order"
                value={entry.Ordinal}
                choices={[{ value: 0, text: "Not said" }, ...orderChoices(Math.max(most, entry.Ordinal))]}
                onChange={(Ordinal) => change({ Ordinal })}
              />
            </Fields>
          </Section>
          <Section title="Becomes">
            <Options label="Carrier" value={CarrierNum} options={carrierOptions} onChange={setPickedCarrier} />
            {isWaiting && all.isError ? (
              <NotNow error={all.error} onRetry={() => void all.refetch()} />
            ) : isWaiting ? (
              <Loading />
            ) : (
              <Options label="Plan" value={PlanNum} options={planOptions} onChange={setPickedPlan} />
            )}
            {!!CarrierNum && (
              <CheckField label="Show all plans for this carrier" checked={showsAll} onChange={setShowsAll} />
            )}
            <p>
              {subscription
                ? `Subscription: the subscriber's existing one, ID ${subscription.SubscriberID ?? ""}`
                : `Subscription: new, with subscriber ID ${tidy(entry).SubscriberID}`}
            </p>
            <ChoiceField
              label="Order"
              value={order}
              choices={orderChoices(Math.min(most, Math.max(count + 1, order)))}
              onChange={setPickedOrder}
            />
            {others.length > 0 && (
              <fieldset className={styles.options}>
                <legend>Also for</legend>
                {others.map(({ InsPendingNum: other, PatNum: member }) => (
                  <CheckField
                    key={other}
                    label={nameFL(personOf(answer, member) ?? {})}
                    checked={!left.has(other)}
                    onChange={(isOn) =>
                      setLeft((one) => new Set(isOn ? [...one].filter((num) => num !== other) : [...one, other]))
                    }
                  />
                ))}
              </fieldset>
            )}
          </Section>
        </div>
      </div>
    </Panel>
  );
}
