// SPDX-License-Identifier: AGPL-3.0-or-later
// Fills an eForm (docs/pages/eform-fill.md): its questions page by page, what the practice keeps about it beside them, Save, and the way into a
// patient's hands. After FrmEFormFillEdit of the Windows app.
import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInPractice, useNow, useTimeAt } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { handOverBlocked, InHand } from "../../../app/InHand";
import { type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { hasFeature } from "../../../app/picking/server";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { MenuButton } from "../../../ui/Menu";
import type { Stroke } from "../../../ui/SignatureBox";
import { notShown } from "../fill/seen";
import { givenBack, openQuestion, Signatures } from "../fill/Unsigned";
import { boxWords, patientsEmptyBox } from "../fill/whose";
import { listOf } from "../reading";
import { AddPerson } from "./AddPerson";
import { ByItself } from "./ByItself";
import {
  boxOf,
  type Draft,
  draftOf,
  type Head,
  isChanged,
  isLocked,
  isSigned,
  type Opened,
  openedOf,
  staysSigned,
  withAnswer,
} from "./draft";
import styles from "./EForm.module.css";
import { EFormCard } from "./EFormCard";
import { Faults } from "./Faults";
import { FormFields } from "./FormFields";
import type { Family } from "./family";
import { HandedEForm } from "./HandedEForm";
import { passOn } from "./handed";
import { whyNoPaper } from "./later";
import { MoveDialog } from "./MoveDialog";
import { usePaging } from "./paging";
import { hasMore } from "./rich";
import { type Field, faultsIn, hiddenIn, openIn, pagesOf, signatureBoxesIn, unseenIn, widthsOf } from "./rules";
import { SignBox } from "./SignBox";
import { type Stored, useEFormSaves } from "./saves";
import { Unseen } from "./Unseen";

const prefix = "eform";
const withOne = (names: ReadonlySet<string>, name: string, isIn: boolean): ReadonlySet<string> =>
  isIn ? new Set([...names, name]) : new Set([...names].filter((one) => one !== name));

export function EFormFill({
  start,
  family: given,
  lists,
  isToHand = false,
}: {
  start: Opened;
  /** `null`: it couldn't be read. */
  family: Family | null;
  lists: Lists<"Defs" | "Prefs">;
  /** It was saved a moment ago, for a patient to get it now. */
  isToHand?: boolean;
}) {
  const memory = useQueryClient();
  const { history } = useRouter();
  const { session } = useSession();
  const rights = useRights();
  const tell = useTell();
  const question = useAsk();
  const today = useToday();
  const now = useNow();
  const timeAt = useTimeAt();
  const inPractice = useInPractice();
  const [opened, setOpened] = useState(start);
  const [draft, setDraft] = useState<Draft>(() => draftOf(start));
  const [family, setFamily] = useState(given);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [isTold, setTold] = useState(false);
  const [isLeaving, setLeaving] = useState(false);
  const [isMoving, setMoving] = useState(false);
  /** The field for which somebody is added to the family. */
  const [adding, setAdding] = useState<string | null>(null);
  /** `given`: the patient has pressed Done, and it is saved. */
  const [hand, setHand] = useState<"here" | "given" | null>(isToHand ? "here" : null);
  const [isHalfDone, setHalfDone] = useState(false);
  /** Some answers go into the chart by themselves, and nobody has asked for it yet. */
  const [isDue, setDue] = useState(false);
  const saves = useEFormSaves();
  const remove = useSave("deleteEForm");
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const importsByItself = hasFeature(parts, "/eforms", "ImportsByItself");

  const { EFormNum, fields, head: before, isMinor, isUnfinished } = opened;
  const { answers, head } = draft;
  const isNew = EFormNum === null;
  const list = `/patients/${before.PatNum}/forms`;
  const shownOn = before.DateTimeShown ? inPractice(before.DateTimeShown).day : undefined;
  // Who makes a form needs no right for it, and may finish it for some hours: whether it is theirs, and for how long, the API knows. The day of a
  // stored one counts for the right's limit.
  const whyNot = isNew || isUnfinished ? undefined : blockedText(rights.missing("EFormEdit", { day: shownOn }));
  const isBusy = saves.isSaving || remove.isSaving;
  const isShut = whyNot !== undefined || isBusy || saves.isOpen;
  const isShutOrSigned = isShut || isLocked(opened, draft);
  const unsaved = isNew ? answers !== opened.answers || draft.signing.size > 0 : isChanged(opened, draft);
  useUnsaved(unsaved || saves.isOpen);

  // For ages that hang on a date field. Once the form is signed it goes on showing what was signed: they count by its own day then, and no longer
  // by today. Who is a minor the API says, always by the form's day.
  const day = shownOn && staysSigned(opened, draft) ? shownOn : today;
  const hidden = useMemo(() => hiddenIn(fields, answers, { isMinor, day }), [fields, answers, isMinor, day]);
  const pages = useMemo(() => pagesOf(fields, hidden), [fields, hidden]);
  const widths = useMemo(() => widthsOf(fields), [fields]);
  /** A text of it has a picture or a table, and the page shows only words. Nobody should sign what they can't see. */
  const isUnseen = pages.some(({ rows }) =>
    rows.some((row) => row.some(({ FieldType, ValueLabel }) => FieldType === "Label" && hasMore(ValueLabel))),
  );
  const isSignedIn = (key: string) => ["new", "stored"].includes(boxOf(opened, draft, key));
  const faults = faultsIn(fields, answers, {
    hidden,
    isSigned: isSignedIn,
    hasNoMedication: draft.hasNoMedication,
  });
  const boxes = signatureBoxesIn(fields, { hidden, isSigned: isSignedIn });
  /** Where the patient is to sign, and nobody has for them. */
  const emptyBox = patientsEmptyBox(boxes);
  const unsigned = boxes.find(({ key }) => key === emptyBox);
  const isConsent = opened.form.FormType === "Consent";
  const mayLeaveOpen = async (does: string): Promise<boolean> => {
    const open = openQuestion(isConsent ? openIn(fields, answers, hidden) : [], does);
    return open === null || (await question(open));
  };
  const told = isTold ? faults : [];
  const paging = usePaging(pages, prefix);

  // ---- Answers ----

  const answer = (key: string, value: string) => {
    if ([...draft.signing.values()].some((strokes) => strokes.length > 0))
      saves.say(
        "The signature that was just drawn is gone, as an answer was changed after it. Please sign again.",
        "info",
      );
    setDraft((was) => withAnswer(was, key, value));
  };
  const sign = (key: string, strokes: readonly Stroke[]) =>
    setDraft((was) => {
      const signing = new Map(was.signing);
      if (strokes.length > 0 || opened.signatures.has(key)) signing.set(key, strokes);
      else signing.delete(key);
      return { ...was, signing };
    });
  const noMedication = (hasNoMedication: boolean) => setDraft((was) => ({ ...was, hasNoMedication }));
  const changeHead = (changes: Partial<Head>) => setDraft((was) => ({ ...was, head: { ...was.head, ...changes } }));
  const noteWrong = (name: string, isWrong: boolean) => setWrong((was) => withOne(was, name, isWrong));
  const box = (field: Field, isInHand = false) => (
    <>
      <SignBox
        field={field}
        state={boxOf(opened, draft, field.key)}
        strokes={draft.signing.get(field.key) ?? []}
        isValid={opened.signatures.get(field.key)?.isValid ?? null}
        drawn={isInHand ? null : (opened.signatures.get(field.key)?.drawn ?? null)}
        // A patient takes away nothing that is signed.
        isLocked={isInHand || isLocked(opened, draft)}
        why={whyNot ?? (isBusy ? "It is being saved." : saves.isOpen ? "Retry first." : undefined)}
        onSign={(strokes) => sign(field.key, strokes)}
      />
      {isUnseen && !isInHand && <p className={styles.unseen}>{notShown}</p>}
    </>
  );

  // Of a new form only what somebody gave here: what came from the records, nobody has answered.
  const unseen = unseenIn(fields, answers, hidden).filter(
    ({ key }) => !isNew || answers.get(key) !== opened.answers.get(key),
  );
  const withMinors = useMemo(() => hiddenIn(fields, answers, { isMinor: true, day }), [fields, answers, day]);
  const kept = unseen.filter(({ key }) => withMinors.has(key));
  const clear = () => setDraft((was) => kept.reduce((draftNow, { key }) => withAnswer(draftNow, key, ""), was));

  // ---- Saving ----

  const isReady = isLeaving && !unsaved && !saves.isOpen;
  useEffect(() => {
    if (!isReady) return;
    setLeaving(false);
    history.push(list);
  }, [isReady, list, history]);

  const take = ({ whole, etag }: Stored) => {
    const next = openedOf(whole, etag);
    setOpened(next);
    setDraft(draftOf(next));
    setTold(false);
    setHalfDone(false);
    // 1.0.0 says so too, and takes nothing over by itself: then a person does it. Where it does, the list of forms asks for it.
    if (whole.IsAutoImportDue && !importsByItself)
      tell({ kind: "warning", text: "Some answers of this form belong in the chart: press Import at the form." });
    if (whole.IsAutoImportDue) setDue(true);
  };
  const close = (stored: Stored | "same") => {
    if (stored !== "same") {
      take(stored);
      tell({ kind: "done", text: "Saved" });
    }
    setLeaving(true);
  };
  const save = async () => {
    saves.say(null);
    if (wrong.size > 0) return saves.say("Please fix data entry errors first.");
    setTold(faults.length > 0);
    const [first] = faults;
    if (first) return paging.lead(first);
    // Nobody is asked while it is still being prepared, but as it is signed.
    if ([...draft.signing.values()].some((strokes) => strokes.length > 0) && !(await mayLeaveOpen("Save"))) return;
    const stored = await saves.save(opened, draft);
    if (stored) close(stored);
  };
  const erase = async () => {
    if (EFormNum === null) return;
    const isYes = await question({
      title: "Delete entire form?",
      text: "It goes for good, with its answers and signatures. Nothing brings it back. What was filed of it in the images stays.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    const gone = await remove.save({ Path: { EFormNum } }, { etag: opened.etag, screens: [listOf(before.PatNum)] });
    if (!gone.ok) return saves.say(wordsFor(gone.error));
    setDraft(draftOf(opened));
    tell({ kind: "done", text: "Deleted" });
    setLeaving(true);
  };

  // ---- In the patient's hands ----

  /** What the staff has done so far is saved first: what the patient does comes back as a save of its own, or not at all. */
  const give = async () => {
    saves.say(null);
    setHalfDone(false);
    if (wrong.size > 0) return saves.say("Please fix data entry errors first.");
    if (!(await mayLeaveOpen("Hand over"))) return;
    if (isNew || unsaved) {
      const stored = await saves.save(opened, draft, { isRequiredSkipped: true });
      if (!stored) return;
      if (stored !== "same") {
        if (isNew) {
          const next = openedOf(stored.whole, stored.etag);
          passOn(memory, { opened: next, family });
          history.replace(`/forms/${next.EFormNum}?Is=eForm&PatNum=${next.head.PatNum}`, undefined, {
            ignoreBlocker: true,
          });
          return;
        }
        take(stored);
      }
    }
    setHand("here");
  };
  const givenAs = useRef(givenBack(null, ""));
  const giveIn = async () => {
    if (isBusy || EFormNum === null) return;
    givenAs.current = givenBack(emptyBox, boxWords(boxes));
    const stored = saves.isOpen
      ? await saves.retry()
      : await saves.giveIn({ ...opened, EFormNum }, draft, timeAt(now.day, now.minutes));
    if (!stored) return;
    take(stored);
    setHand("given");
  };
  const isLeft = useRef(false);
  isLeft.current = unsaved && !saves.isOpen;
  const wasGiven = hand === "given";
  const onBack = useCallback(() => {
    setHand(null);
    if (wasGiven) tell(givenAs.current);
    else setHalfDone(isLeft.current);
  }, [wasGiven, tell]);

  const whySave = whyNot ?? (saves.isOpen ? "Retry first." : undefined);
  const saveFirst = isNew || unsaved ? "Save it first." : isUnfinished ? "It is still being filled." : undefined;
  const whyNoHand =
    whySave ??
    (hasFeature(parts, "/eforms", "UnfinishedForms") ? undefined : "This comes with a later version of the server.") ??
    (isUnseen ? notShown : undefined) ??
    handOverBlocked(session).why;
  const { message } = saves;
  return (
    <div className={styles.page}>
      <PageHead
        title={head.Description || "eForm"}
        actions={
          <>
            <Button why={whyNoHand} busy={isBusy} onPress={() => void give()}>
              Hand to patient
            </Button>
            {before.SaveImageCategory !== null && <Button why={whyNoPaper ?? saveFirst}>Save to Images</Button>}
            <Button icon="print" why={whyNoPaper ?? saveFirst}>
              Print
            </Button>
            <Button kind="primary" why={whySave} busy={isBusy} onPress={() => void save()}>
              Save
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                { text: "Change Pat", why: isNew ? "Save it first." : whySave, onSelect: () => setMoving(true) },
                "line",
                {
                  text: "Delete",
                  isDanger: true,
                  ...(isNew ? { why: "It isn't saved yet." } : rights.missing("EFormDelete", { day: shownOn })),
                  onSelect: () => void erase(),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      >
        {!isNew && (isConsent || opened.head.DateTimeSubmitted) && (
          <Signatures empty={emptyBox} boxes={boxWords(boxes)} />
        )}
        <Link to={list} className={styles.back}>
          ‹ Forms
        </Link>
      </PageHead>
      {/* After a patient has given it in: the staff has the page again, and asks in their own name. */}
      {isDue && importsByItself && hand === null && !isLeaving && EFormNum !== null && (
        <div className={styles.due}>
          <ByItself
            PatNum={before.PatNum}
            EFormNum={EFormNum}
            Description={before.Description}
            onImport={() => history.push(`${list}?Import=${EFormNum}&Is=eForm`)}
            onClose={() => setDue(false)}
          />
        </div>
      )}
      <div className={styles.columns}>
        <div className={styles.main}>
          {message?.is === "open" && (
            <Bar
              kind="danger"
              actions={
                <Button
                  busy={saves.isSaving}
                  onPress={() => void saves.retry().then((stored) => stored && close(stored))}
                >
                  Retry
                </Button>
              }
            >
              {message.text}
            </Bar>
          )}
          {message?.is === "look" && (
            <Bar
              kind="danger"
              actions={
                <>
                  <Button onPress={() => window.open(list, "_blank", "noopener")}>Forms in a new window</Button>
                  <Button onPress={saves.isNotThere}>It isn't there</Button>
                </>
              }
            >
              {message.text}
            </Bar>
          )}
          {(message?.is === "said" || message?.is === "refused") && (
            <Bar kind={message.is === "said" ? message.kind : "danger"} onClose={() => saves.say(null)}>
              {message.text}
            </Bar>
          )}
          {isHalfDone && (
            <Bar kind="warning" onClose={() => setHalfDone(false)}>
              The patient gave it back without Done. What they typed is here, and not saved yet.
            </Bar>
          )}
          {isUnfinished && !isHalfDone && (
            <Bar kind="info">
              This form is being filled: what is required may be missing. It is finished when the patient gives it in,
              or with Save.
            </Bar>
          )}
          {whyNot && <Bar kind="info">{`This form can only be read. ${whyNot}`}</Bar>}
          {isSigned(opened) && !whyNot && (
            <Bar
              kind="info"
              actions={
                !draft.isUnlocked && (
                  <Button onPress={() => setDraft((was) => ({ ...was, isUnlocked: true }))}>Unlock</Button>
                )
              }
            >
              Signed. All signatures go with the first answer that is changed.
            </Bar>
          )}
          <Unseen
            kept={kept}
            ofMinors={unseen.filter((one) => !kept.includes(one))}
            answers={answers}
            onClear={isShutOrSigned ? undefined : clear}
          />
          <Faults faults={told} onGo={paging.lead} />
          <section
            className={styles.sheet}
            aria-label={head.Description || "eForm"}
            style={{ maxWidth: `${Math.max(36, (opened.form.MaxWidth || 450) / 11.5)}rem` }}
          >
            <div ref={paging.place} tabIndex={-1} className={styles.about}>
              {paging.words}
            </div>
            {paging.page ? (
              <FormFields
                page={paging.page}
                widths={widths}
                answers={answers}
                faults={new Map(told.map(({ key, text }) => [key, text]))}
                family={family}
                isLocked={isShutOrSigned}
                isInHand={false}
                prefix={prefix}
                box={box}
                hasNoMedication={draft.hasNoMedication}
                onNoMedication={noMedication}
                onAnswer={answer}
                onWrong={noteWrong}
                onAddPerson={rights.may("PatientEdit") ? setAdding : undefined}
              />
            ) : (
              <p className={styles.quiet}>Nothing of this form is asked of this patient.</p>
            )}
            {pages.length > 1 && (
              <div className={styles.foot}>
                <Button why={paging.isFirst ? "This is the first page." : undefined} onPress={paging.back}>
                  Previous page
                </Button>
                <Button why={paging.isLast ? "This is the last page." : undefined} onPress={paging.next}>
                  Next page
                </Button>
              </div>
            )}
          </section>
        </div>
        <div className={styles.side}>
          <EFormCard
            head={head}
            isNew={isNew}
            hasCategory={before.SaveImageCategory !== null}
            Defs={lists.Defs}
            readOnly={isShut}
            onChange={changeHead}
            onWrong={noteWrong}
          />
        </div>
      </div>
      {hand && EFormNum !== null && (
        <InHand
          title={head.Description || "Your form"}
          practice={prefOf(lists.Prefs, "PracticeTitle")}
          saves={[{ Operation: "saveEForm", Body: { EFormNum } }]}
          isDone={wasGiven}
          onBack={onBack}
        >
          <HandedEForm
            pages={pages}
            widths={widths}
            answers={answers}
            faults={faults}
            family={family}
            isLocked={isSigned(opened)}
            isBusy={isBusy}
            message={message}
            hasNoMedication={draft.hasNoMedication}
            isUnseen={isUnseen}
            box={(field) => box(field, true)}
            onNoMedication={noMedication}
            onAnswer={answer}
            onDone={() => void giveIn()}
            unsigned={unsigned ? { key: unsigned.key, page: unsigned.page, text: "" } : null}
          />
        </InHand>
      )}
      {adding !== null && family && (
        <AddPerson
          // The head of the family comes first in the list.
          Guarantor={family.people[0]?.PatNum ?? before.PatNum}
          EFormNum={EFormNum}
          onAdded={(person) => {
            setFamily({ ...family, people: [...family.people.filter((one) => one.PatNum !== person.PatNum), person] });
            answer(adding, String(person.PatNum));
            setAdding(null);
          }}
          onClose={() => setAdding(null)}
        />
      )}
      {isMoving && (
        <MoveDialog
          PatNum={head.PatNum}
          onChoose={(PatNum) => {
            changeHead({ PatNum });
            setMoving(false);
            saves.say(null);
            tell({ kind: "info", text: "The form goes to the other patient when you save." });
          }}
          onClose={() => setMoving(false)}
        />
      )}
    </div>
  );
}
