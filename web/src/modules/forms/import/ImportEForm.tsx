// SPDX-License-Identifier: AGPL-3.0-or-later
// Import of a filled eForm, in the place of the patient's list of forms, which has opened the patient (docs/pages/eform-fill.md). What goes into the
// chart without a person, the API does; here somebody looks at every answer.
import { useEffect, useMemo, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { shortDate, useToday } from "../../../ui/dates";
import { Empty, Failed, Loading } from "../../../ui/States";
import { isSigned, openedOf } from "../eform/draft";
import { familyOf } from "../eform/family";
import { type Field, hiddenIn } from "../eform/rules";
import { type AroundEForm, bodyOfEForm, type Picked, pendingOf, rowsOfEForm, takenOn, type Waits } from "./eform-rows";
import { ImportAnswers, Shell, type Source } from "./ImportAnswers";
import { listsOf } from "./rows";
import { withPending } from "./typed-insurance";

const needed = ["Referrals", "Medications", "DiseaseDefs", "Prefs", "PatFieldDefs", "PatFieldPickItems"] as const;
const nobody = { people: [], insurances: [] };
const numberIn = (kind: "InsSubNum" | "InsPendingNum", answer: string) =>
  Number(new RegExp(`^${kind}: *(\\d+)$`).exec(answer)?.[1]) || null;

/** What the picked insurance has. One that isn't there any more is left out, and the line says so. */
async function readPicked(
  fields: readonly Field[],
  { InsSubs }: Schemas["InsPlansToChoose"],
): Promise<ReadonlyMap<string, Picked>> {
  const orGone = async <T,>(read: Promise<{ data: T }>): Promise<T | null> => {
    try {
      return (await read).data;
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  };
  const found = new Map<string, Picked>();
  for (const { FieldType, ValueString: answer } of fields) {
    if (FieldType !== "InsPick") continue;
    const InsPendingNum = numberIn("InsPendingNum", answer);
    const one = InsSubs.find(({ InsSubNum }) => InsSubNum === numberIn("InsSubNum", answer));
    if (InsPendingNum) {
      const other = await orGone(ask("getInsPending", { Path: { InsPendingNum } }));
      if (other) {
        const { CarrierName = "", SubscriberID = "", GroupName, GroupNum, Employer, Phone } = other;
        const PatNumSubscriber = other.PatNumSubscriber ?? null;
        found.set(answer, { PatNumSubscriber, CarrierName, SubscriberID, GroupName, GroupNum, Employer, Phone });
      }
    } else if (one) {
      const plan = await orGone(ask("getInsPlan", { Path: { PlanNum: one.PlanNum } }));
      const { Subscriber: PatNumSubscriber, CarrierName, SubscriberID = "" } = one;
      if (plan)
        found.set(answer, {
          PatNumSubscriber,
          CarrierName,
          SubscriberID,
          GroupName: plan.GroupName,
          GroupNum: plan.GroupNum,
        });
    }
  }
  return found;
}
/** `null` until it is there. */
function usePicked(fields: readonly Field[] | undefined, choices: Schemas["InsPlansToChoose"] | undefined) {
  const [state, setState] = useState<{ picked?: ReadonlyMap<string, Picked>; error?: unknown }>({});
  const [attempt, setAttempt] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is another read
  useEffect(() => {
    if (!fields || !choices) return undefined;
    let isOver = false;
    setState({});
    readPicked(fields, choices).then(
      (picked) => !isOver && setState({ picked }),
      (error: unknown) => !isOver && setState({ error }),
    );
    return () => {
      isOver = true;
    };
  }, [fields, choices, attempt]);
  return { ...state, retry: () => setAttempt((count) => count + 1) };
}

/** Of this one form. Our types don't have it yet. */
const waitsIn = (history: object | undefined, EFormNum: number): Waits | undefined =>
  (
    history as { HealthWaiting?: { Forms?: readonly (Waits & { EFormNum: number })[] } | null } | undefined
  )?.HealthWaiting?.Forms?.find((one) => one.EFormNum === EFormNum);

export function ImportEForm({
  PatNum,
  EFormNum,
  onClose,
}: {
  PatNum: number;
  EFormNum: number;
  /** It is done: back to the list of forms. */
  onClose: () => void;
}) {
  const source = useMemo(
    (): Source<AroundEForm> => ({
      form: { EFormNum },
      address: `/forms/${EFormNum}?Is=eForm&PatNum=${PatNum}`,
      rowsOf: (around, edits) => withPending(rowsOfEForm(around, edits), around, edits, EFormNum),
      bodyOf: bodyOfEForm,
      pendingOf,
    }),
    [PatNum, EFormNum],
  );
  const today = useToday();
  const inPractice = useInPractice();
  const { lists, error: listError, refetch } = useLists(...needed);
  const whole = useApi("getEFormWhole", { Path: { EFormNum } }, { old: { types: ["eform.*"], PatNum } });
  const chart = useApi("getPatientFormImport", { Path: { PatNum }, Query: { EFormNum } });
  const opened = useMemo(() => (whole.data ? openedOf(whole.data.data, whole.data.etag) : null), [whole.data]);
  const links = opened?.fields.map(({ DbLink }) => DbLink) ?? [];
  const hasAllergies = links.some((link) => link.startsWith("allerg"));
  // A name that the list doesn't have goes another way, so the lines wait for it.
  const definitions = useApi(
    "listAllergyDefs",
    { Query: { Limit: 1000 } },
    { isOn: hasAllergies, old: { types: ["allergydef.*"] } },
  );
  const hasPick = opened?.fields.some(({ FieldType }) => FieldType === "InsPick") ?? false;
  const choices = useApi("getInsPlansToChoose", { Path: { PatNum }, Query: { ForForm: true } }, { isOn: hasPick });
  const { picked, error: pickError, retry } = usePicked(hasPick ? opened?.fields : undefined, choices.data?.data);

  // What the API says still waits of it. An older one says nothing of that, and whoever may not read it goes by the answers.
  const hasHealth = opened?.fields.some(
    ({ DbLink, FieldType }) => FieldType === "MedicationList" || /^(allerg|problem)/.test(DbLink),
  );
  const history = useApi("getMedicalHistory", { Path: { PatNum } }, { isOn: hasHealth ?? false });
  const waits = useMemo(() => waitsIn(history.data?.data, EFormNum), [history.data, EFormNum]);

  const now = chart.data?.data;
  const allergies = definitions.data?.data.Items;
  const isReady =
    (!hasHealth || history.data || history.error) &&
    (!hasAllergies || allergies) &&
    (!hasPick || (choices.data && picked));
  const around = useMemo((): AroundEForm | null => {
    if (!opened || !now || !lists || !isReady) return null;
    const { fields, answers, isMinor, form, head } = opened;
    const dayOf = (at: string | null) => (at ? inPractice(at).day : undefined);
    const shownOn = dayOf(head.DateTimeShown);
    const day = isSigned(opened) && shownOn ? shownOn : today;
    const isOn = (name: string) => prefOf(lists.Prefs, name) !== "0";
    return {
      sheet: { SheetType: "PatientForm", IsWebForm: false },
      fields: [],
      chart: now,
      ...listsOf(lists, allergies ?? []),
      region: prefOf(lists.Prefs, "LanguageAndRegion"),
      today,
      form: { EFormNum, PatNum, Status: form.Status ?? "None", DateTimeShown: head.DateTimeShown },
      given: fields,
      hidden: hiddenIn(fields, answers, { isMinor, day }),
      takenOn: takenOn(dayOf(head.DateTimeSubmitted), shownOn, today),
      family: choices.data ? familyOf(choices.data.data) : nobody,
      picked: picked ?? new Map(),
      patFields: { defs: lists.PatFieldDefs, items: lists.PatFieldPickItems },
      // On, where nobody has said otherwise.
      asOther: { allergies: isOn("EFormImportAllergiesAsOther"), problems: isOn("EFormImportProblemsAsOther") },
      waits,
    };
  }, [opened, now, lists, isReady, allergies, choices.data, picked, waits, today, inPractice, EFormNum, PatNum]);

  const words = (heading: string, text: string) => (
    <Shell PatNum={PatNum}>
      <Empty title={heading}>
        <p>{text}</p>
      </Empty>
    </Shell>
  );
  const reads = [whole, chart, definitions, choices];
  const error = reads.find((one) => !one.data && one.error)?.error ?? pickError ?? listError;
  const isGone = error instanceof ApiError && error.status === 404;
  if (isGone || (opened && opened.head.PatNum !== PatNum))
    return words("This patient has no such eForm", "It may have been deleted, or the number in the address is wrong.");
  if (opened?.isUnfinished)
    return words(
      "This eForm is still being filled",
      "It can be imported once the patient has given it in, or somebody has saved it with everything that is required.",
    );
  if (error) {
    const trouble = troubleOf(error);
    const again = () => {
      refetch();
      if (pickError) retry();
      for (const one of reads) if (one.error) void one.refetch();
    };
    return (
      <Shell PatNum={PatNum}>
        <Failed title={trouble.title} request={trouble.request} onRetry={again}>
          <p>{trouble.text}</p>
        </Failed>
      </Shell>
    );
  }
  if (!around || !opened)
    return (
      <Shell PatNum={PatNum}>
        <Loading>Reading the form</Loading>
      </Shell>
    );
  const { Description, DateTimeShown } = opened.head;
  const about = [Description, DateTimeShown && shortDate(inPractice(DateTimeShown).day)].filter(Boolean).join(", ");
  return <ImportAnswers PatNum={PatNum} onClose={onClose} around={around} about={about} source={source} />;
}
