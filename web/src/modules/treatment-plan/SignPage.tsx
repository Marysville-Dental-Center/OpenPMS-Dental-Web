// SPDX-License-Identifier: AGPL-3.0-or-later
// Sign TP (FormTPsign of the Windows app): what is signed, and beside it where the patient and the practice sign. It is signed on this screen,
// or the tablet goes to the patient.
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Answer, HandedSaves, Named } from "../../api/client";
import type { Operations } from "../../api/types";
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { useApi } from "../../app/data";
import { handOverBlocked, InHand } from "../../app/InHand";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { nameOf, usePatient } from "../../app/patient";
import { useRights } from "../../app/rights";
import { useSigner } from "../../app/Signer";
import { useSession } from "../../app/session";
import { useWhose } from "../../app/whose";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { Card, PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { useKeys } from "../../ui/keys";
import { MenuButton } from "../../ui/Menu";
import { Empty, Failed, Loading } from "../../ui/States";
import { comesLater } from "./actions";
import type { Plan, Screen } from "./answers";
import { useCan } from "./can";
import { estimateOf, payerOf } from "./estimate";
import { HandedPlan, headingOf, type Option } from "./HandedPlan";
import { KeptCopy } from "./KeptCopy";
import type { Lists } from "./lists";
import { canBeOffered, type Offered, OfferForm } from "./OfferForm";
import { PlanSheet } from "./PlanSheet";
import { paperBody, paperOf } from "./paper";
import { PlanPaper } from "./planPaper";
import { dayOf } from "./plans";
import { gone, Read, Trouble } from "./Read";
import { type Reading, refusalOf, useLists, usePlanRows, useScreen } from "./reading";
import { rowsOf, sumOf } from "./rows";
import styles from "./Sign.module.css";
import { BoxCard, OptionList } from "./SignBoxes";
import { timeOf } from "./scheduled";
import { type NotDone, versionOf } from "./sending";
import {
  type BoxDraft,
  choiceNote,
  emptyBox,
  optionsOf,
  signable,
  signBody,
  type signedLines,
  staysOpenNote,
  useSigning,
} from "./signing";
import { useNoFee } from "./useNoFee";

type Stored = Operations["getTreatPlan"]["Answer"];

export function SignPage({ number }: PageProps) {
  return number ? <OfPlan key={number} TreatPlanNum={number} /> : <Empty title="There is no such treatment plan" />;
}

function OfPlan({ TreatPlanNum }: { TreatPlanNum: number }) {
  const read = useApi("getTreatPlan", { Path: { TreatPlanNum } });
  const PatNum = read.data?.data.PatNum ?? null;
  const { select } = usePatient();
  useWhose(PatNum, null);
  useEffect(() => {
    if (PatNum !== null) void select(PatNum);
  }, [PatNum, select]);
  if (!read.data || PatNum === null)
    return (
      <div className={styles.page}>
        <PageHead title="Sign TP" />
        <Read data={undefined} error={read.error} retry={() => void read.refetch()} gone={gone}>
          {() => null}
        </Read>
      </div>
    );
  return <OfPatient PatNum={PatNum} read={read.data} />;
}

function OfPatient({ PatNum, read }: { PatNum: number; read: Answer<Stored> }) {
  const { lists, error, retry } = useLists();
  const reading = useScreen(PatNum, null);
  const { screen } = reading;
  const found = screen?.TreatPlans.find((one) => one.TreatPlanNum === read.data.TreatPlanNum);
  const { plan, isReading, error: unread, retry: again } = usePlanRows(PatNum, null, found);
  const trouble = reading.error ?? error ?? unread;
  if (trouble && (!screen || !lists || unread || refusalOf(trouble).isFinal)) {
    const { title, text, request } = refusalOf(trouble);
    const readAgain = () => {
      reading.retry();
      again();
      if (error) retry();
    };
    return (
      <div className={styles.page}>
        <PageHead title="Sign TP" />
        <Failed title={title} request={request} onRetry={readAgain}>
          <p>{text}</p>
        </Failed>
      </div>
    );
  }
  if (!screen || !lists || isReading) return <Loading>Reading the treatment plan</Loading>;
  if (!plan)
    return (
      <Empty title={gone}>
        <Link to={`/patients/${PatNum}/treatment-plan`}>Treatment Plan</Link>
      </Empty>
    );
  return <Sign screen={screen} reading={reading} plan={plan} read={read} lists={lists} />;
}

const how = { isLimited: true, hasTaxColumn: false, hasBothFees: false };

/** A saved plan with its rows and what they come to. */
function optionOf(screen: Screen, plan: Plan, lists: Lists, today: string): Option {
  const rows = rowsOf(screen, plan, lists, how, false);
  const sum = sumOf(rows);
  const payer = payerOf(screen, plan, sum, lists.hidesInsurance);
  return { plan, rows, estimate: estimateOf(rows, sum, { plan, payer, isLimited: true, asOf: today, today }) };
}

/** What a signature is bound to. When it is another one, nobody has signed it yet. */
const boundTo = ({ plan, rows }: Option): string =>
  JSON.stringify([plan.DateTP, plan.Note, rows.map((row) => [row.key, row.description, row.patient])]);

const signedAbout = (isSigned: boolean, name: string | undefined, moment: string | null | undefined) => {
  if (!isSigned) return undefined;
  const when = moment ? ` on ${shortDate(dayOf(moment))} at ${timeOf(moment)}` : "";
  return `Signed${name ? ` by ${name}` : ""}${when}`;
};

const savesOf = ([own, ...others]: Offered): HandedSaves => {
  const save = ({ plan: { TreatPlanNum } }: Option): Named => ({ Operation: "signTreatPlan", Path: { TreatPlanNum } });
  return [save(own), ...others.map(save)];
};

const unsigned = { strokes: [], isElectronic: false };

function Sign({
  screen,
  reading,
  plan,
  read,
  lists,
}: {
  screen: Screen;
  reading: Reading;
  plan: Plan;
  read: Answer<Stored>;
  lists: Lists;
}) {
  const { PatNum } = screen;
  const { TreatPlanNum } = plan;
  const { LName = "", FName = "", ...others } = screen.Patient;
  const patient = nameOf({ ...others, LName, FName });
  // The kept copy, asked for by View and Print TP.
  const [{ copy }] = useAddress();
  const stored = read.data;
  const router = useRouter();
  const { drawsPaper } = useCan();
  const rights = useRights();
  const tell = useTell();
  const askFirst = useAsk();
  const mayShow = useNoFee(PatNum);
  const openPanel = useOpenPanel();
  const { session } = useSession();
  const { sign, isSaving } = useSigning(PatNum, screen.TreatPlans);
  const ClinicNum = screen.Patient.ClinicNum ?? 0;
  const rules = useMemo(() => lists.signBoxes(ClinicNum), [lists, ClinicNum]);
  const begin = () => ({
    Patient: emptyBox(stored.SignatureText),
    Practice: emptyBox(stored.SignaturePracticeText),
  });
  const [boxes, setBoxes] = useState(begin);
  const change = (which: "Patient" | "Practice", next: Partial<BoxDraft>) =>
    setBoxes((all) => ({ ...all, [which]: { ...all[which], ...next } }));
  // Another person signs now: what was drawn here before was somebody else's.
  const signers = {
    Patient: useSigner(() => change("Patient", unsigned)),
    Practice: useSigner(() => change("Practice", unsigned)),
  };
  const [trouble, setTrouble] = useState<NotDone | null>(null);

  const options = useMemo(() => {
    const [, ...others] = optionsOf(screen.TreatPlans, TreatPlanNum);
    const of = (one: Plan) => optionOf(screen, one, lists, reading.today);
    // With the rows that were read for it, when the first answer left them out.
    return [of(plan), ...others.map(of)] as const;
  }, [screen, plan, lists, reading.today, TreatPlanNum]);
  const staysOpen = staysOpenNote(screen.TreatPlans, TreatPlanNum);
  const [own] = options;
  const can = signable(plan, screen.TreatPlans, lists.keepsSignedCopy);
  const kept = can.is === "signed" ? can.DocNum : copy && plan.IsFileThere ? plan.DocNum : null;
  const isOpen = kept === null && (can.is === "yes" || can.is === "lost");

  /** Of the plan that is drawn here, which is the one in the page's answer. With it the signature goes, so none is for a plan that nobody has seen. */
  const shownVersion = (number: number) =>
    versionOf(screen, "treatplans", number) ?? (number === TreatPlanNum ? read.etag : undefined);
  // Somebody has changed what is signed here while a signature was drawn: that one was for the plan as it was.
  const bound = `${shownVersion(TreatPlanNum)} ${boundTo(own)}`;
  const [seen, setSeen] = useState(bound);
  const [isNew, setNew] = useState(false);
  // While a save is on its way the new version may be one's own. Only when it was refused is it somebody else's.
  if (bound !== seen && !isSaving) {
    setSeen(bound);
    if ([boxes.Patient, boxes.Practice].some((box) => box.strokes.length > 0 || box.isElectronic)) {
      setNew(true);
      setBoxes({ Patient: { ...boxes.Patient, ...unsigned }, Practice: { ...boxes.Practice, ...unsigned } });
    }
  }

  const Body = isOpen ? signBody(stored, own.estimate.patient, boxes, ClinicNum) : null;
  useUnsaved(Body !== null);
  const back = `/patients/${PatNum}/treatment-plan?plan=${TreatPlanNum}`;
  // It goes back once nothing is unsaved any more, so that nobody is asked about what was just saved.
  const [isDone, setDone] = useState(false);
  useEffect(() => {
    if (isDone && Body === null) router.history.push(back);
  }, [isDone, Body, back, router]);

  const right = blockedText(rights.missing("TreatPlanSign", { day: plan.DateTP ?? undefined }));
  const save = async () => {
    if (isSaving || right || !isOpen) return;
    if (!Body) {
      setDone(true);
      return;
    }
    if (!(await mayShow(own.rows, "Sign"))) return;
    // The copy and the signature are one save, so it is asked before.
    const NoCopy =
      can.is === "lost" &&
      lists.keepsSignedCopy &&
      !(await askFirst({
        title: "Signed document",
        text: "Cannot find saved copy of signed PDF, would you like to resave the document?",
        yes: "Save it again",
        no: "Sign without a copy",
      }));
    const done = await sign(
      TreatPlanNum,
      { ...Body, ...(NoCopy && { NoCopy }) },
      {
        etag: shownVersion(TreatPlanNum),
        // Only for a box in which something was done.
        signers: [Body.Patient && signers.Patient.signer, Body.Practice && signers.Practice.signer],
      },
    );
    if (done.is !== "done") {
      setTrouble(done);
      return;
    }
    signers.Patient.used();
    signers.Practice.used();
    tell({ kind: done.data.kind, text: done.data.lines.join("\n") });
    setBoxes(begin());
    setTrouble(null);
    setDone(true);
  };
  useKeys([{ keys: "Ctrl+S", does: "Save the signatures", run: () => void save() }]);

  // ---- In the patient's hands ----

  const [isAsking, setAsking] = useState(false);
  /** What the patient has to choose from. Null: nobody has it. */
  const [offered, setOffered] = useState<Offered | null>(null);
  /** The versions of what the patient holds. What changes here meanwhile is another plan than the one they read. */
  const given = useRef<ReadonlyMap<number, string | null | undefined>>(new Map());
  const handOver = async (options: Offered) => {
    const rows = options.flatMap((one) => one.rows);
    if (!(await mayShow(rows, "Hand over"))) return;
    given.current = new Map(options.map(({ plan: { TreatPlanNum: number } }) => [number, shownVersion(number)]));
    setOffered(options);
  };
  const [after, setAfter] = useState<(ReturnType<typeof signedLines> & { number: number; heading: string }) | null>(
    null,
  );
  const signHanded: Parameters<typeof HandedPlan>[0]["onSign"] = async (option, { strokes, name }) => {
    const number = option.plan.TreatPlanNum;
    const isOpened = number === TreatPlanNum;
    // Another option has no signature yet, and so no words beside one.
    const before: Partial<Stored> = isOpened ? stored : {};
    const Patient = { ...emptyBox(before.SignatureText), strokes, ...(name && { name }) };
    const Practice = emptyBox(before.SignaturePracticeText);
    const signed = signBody(before, option.estimate.patient, { Patient, Practice }, ClinicNum);
    const done = await sign(number, signed ?? {}, { etag: given.current.get(number) });
    if (done.is === "done") {
      setAfter({ ...done.data, number, heading: headingOf(option) });
      setTrouble(null);
    }
    // Nobody of the staff saw it: it stands on the page when they are back.
    else setTrouble(done);
    return done;
  };
  const onBack = useCallback(() => setOffered(null), []);
  const handBlocked = plan.IsSignedByPatient
    ? { why: "The patient has signed this plan." }
    : rules.Patient.isForProviders
      ? { why: "On this practice's layout only a provider signs in this box." }
      : can.is === "lost"
        ? { why: "The signed document is lost. Sign on this screen: it asks first what is to become of it." }
        : Body !== null
          ? { why: "Save or clear what is signed here first." }
          : handOverBlocked(session);

  // One that is signed already, by one of the two, isn't drawn anew: its rows are what was signed.
  const isDrawn = drawsPaper && paperOf(plan).is === "drawn";
  const sheet = (
    <PlanSheet option={own} name={patient} screen={screen} lists={lists} isSigned={drawsPaper && !isDrawn} />
  );
  const whole = paperOf(plan);
  const noPaper = whole.is === "none" ? whole.why : comesLater;
  const entries = [
    { text: "Edit Treatment Plan", onSelect: () => void openPanel("treatment-plan", { TreatPlanNum }) },
    ...(kept !== null || isDrawn ? [] : [{ text: "Print TP", why: noPaper, onSelect: () => {} }]),
    ...(right ? [{ text: "Save", why: right, onSelect: () => {} }] : []),
  ];
  const sides = (["Patient", "Practice"] as const).flatMap((which) => {
    const rule = rules[which];
    return rule ? [{ which, rule }] : [];
  });
  return (
    <div className={styles.page}>
      <PageHead
        title="Sign TP"
        about={[headingOf(own), plan.DateTP && `saved ${shortDate(plan.DateTP)}`].filter(Boolean).join(", ")}
        actions={
          <>
            {isOpen && !right && (
              <Button
                {...handBlocked}
                onPress={() => (canBeOffered(options).length > 1 ? setAsking(true) : handOver([own]))}
              >
                Hand to patient
              </Button>
            )}
            <MenuButton icon="more" iconOnly entries={entries}>
              More for this plan
            </MenuButton>
            {isOpen && !right && (
              <Button kind="primary" busy={isSaving} onPress={() => void save()}>
                Save
              </Button>
            )}
          </>
        }
      >
        <Link to={back}>{patient}</Link>
      </PageHead>
      {after && (
        <Bar
          kind={after.kind}
          onClose={() => setAfter(null)}
          actions={
            after.number !== TreatPlanNum && (
              <Button onPress={() => router.history.push(`/treatment-plans/${after.number}/sign`)}>Show it</Button>
            )
          }
        >
          {after.number !== TreatPlanNum && <p>{`The patient chose ${after.heading}.`}</p>}
          {after.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </Bar>
      )}
      <Trouble of={trouble} />
      {isOpen && !right && handOverBlocked(session).why && (
        <Bar kind="info">
          Hand to patient comes with a later version of the web server. Until then the patient signs on this screen.
        </Bar>
      )}
      {isNew && (
        <Bar kind="warning" onClose={() => setNew(false)}>
          The plan was changed just now. Look at it as it is now, and sign again.
        </Bar>
      )}
      {can.is === "no" && <Bar kind="info">{can.why}</Bar>}
      {can.is === "signed" && <Bar kind="info">{can.text}</Bar>}
      {kept !== null ? (
        <KeptCopy DocNum={kept} TreatPlanNum={TreatPlanNum} />
      ) : (
        <div className={`${styles.columns} ${isOpen ? "" : styles.alone}`}>
          {isDrawn ? (
            // Anew for each version of the plan, and otherwise it stays as it is while somebody signs.
            <PlanPaper
              key={read.etag}
              body={paperBody(screen, plan, { isLimited: true, byTooth: false, today: reading.today })}
              sheet={sheet}
            />
          ) : (
            sheet
          )}
          {isOpen && (
            <div className={styles.side}>
              {options.length > 1 && (
                <Card title="Options of this patient">
                  <OptionList
                    options={options}
                    onChoose={(next) => router.history.push(`/treatment-plans/${next}/sign`)}
                  />
                  <p className={styles.quiet}>{choiceNote(options.map((one) => one.plan))}</p>
                </Card>
              )}
              {staysOpen && <Bar kind="info">{staysOpen}</Bar>}
              {sides.map(({ which, rule }) => (
                <BoxCard
                  key={which}
                  rule={rule}
                  box={boxes[which]}
                  isSigned={which === "Patient" ? plan.IsSignedByPatient : plan.IsSignedByPractice}
                  about={
                    which === "Patient"
                      ? signedAbout(plan.IsSignedByPatient, stored.SignatureText, stored.DateTSigned)
                      : signedAbout(plan.IsSignedByPractice, stored.SignaturePracticeText, stored.DateTPracticeSigned)
                  }
                  right={right}
                  user={session.User}
                  isProvider={lists.isProvider}
                  other={signers[which]}
                  onChange={(next) => change(which, next)}
                />
              ))}
            </div>
          )}
        </div>
      )}
      {isAsking && (
        <OfferForm
          options={options}
          onHand={(next) => {
            setAsking(false);
            handOver(next);
          }}
          onClose={() => setAsking(false)}
        />
      )}
      {offered && (
        <InHand
          title={offered.length > 1 ? "Which treatment do you choose?" : "Your treatment plan"}
          practice={lists.practiceTitle}
          about={`${patient} · ${shortDate(reading.today)}`}
          saves={savesOf(offered)}
          isDone={after !== null}
          onBack={onBack}
        >
          <HandedPlan
            options={offered}
            declinesOthers={options.length > 1}
            label={rules.Patient.label}
            hasName={rules.Patient.hasName}
            onSign={signHanded}
          />
        </InHand>
      )}
    </div>
  );
}
