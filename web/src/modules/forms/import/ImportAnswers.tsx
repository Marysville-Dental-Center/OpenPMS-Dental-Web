// SPDX-License-Identifier: AGPL-3.0-or-later
// The table of an import: each answer of a form beside what the chart has. What is ticked goes to the chart in one save, and only an insurance that
// waits is a save of its own, before the rest (docs/pages/patient-forms.md). A sheet and an eForm each bring their own lines.
import { useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Empty } from "../../../ui/States";
import { wentWrong } from "../fill/saves";
import { listOf } from "../reading";
import { Cards } from "./Cards";
import styles from "./Import.module.css";
import {
  type Around,
  againstNone,
  changedSince,
  type Edits,
  isNew,
  leftOutIn,
  mixedOf,
  type Row,
  stoppedByNone,
  stopsOf,
  toCompare,
  unlistedText,
  writtenTooOf,
} from "./rows";
import { type ToList, toListOf, useToList } from "./toList";
import { insuranceLeft } from "./typed-insurance";
import { ValueField } from "./ValueField";

const title = "Import";

/** Who of the family has an address of their own and kept it. Only a newer server says it. */
function keptBy(answer: object, members: Around["chart"]["Members"]): string {
  const { MembersNotChanged = [] } = answer as { MembersNotChanged?: readonly number[] };
  const names = MembersNotChanged.map((number) => {
    const one = members.find(({ PatNum }) => PatNum === number);
    return one ? `${one.FName} ${one.LName}` : `#${number}`;
  });
  return names.length > 0 ? `Kept as it was: ${names.join(", ")}, Address` : "";
}

export function Shell({
  about,
  actions,
  PatNum,
  children,
}: {
  about?: string;
  actions?: React.ReactNode;
  PatNum: number;
  children: React.ReactNode;
}) {
  return (
    <div className={styles.page}>
      <PageHead title={title} about={about} actions={actions}>
        <Link to={`/patients/${PatNum}/forms`} className={styles.back}>
          ‹ Forms
        </Link>
      </PageHead>
      {children}
    </div>
  );
}

/** Why an answer would be left out, and what the chart has then. */
function leftWords({ section, unlisted, given, does, isWaiting }: Row): string {
  if (unlisted && !unlisted.inChart)
    return unlisted.hasOther
      ? ` isn't ticked (${section}): the chart won't have it.`
      : ` can't be kept as it is (${section}): the practice's list doesn't have it, and has no “Other”. Tick “Add this name to the practice's list”.`;
  const said = given ? ` (${section}), answered “${given}”,` : ` (${section})`;
  if (unlisted?.inChart) return ` (${section}) is in the chart as “Other”, and not in the practice's list.`;
  if (isWaiting) return `${said} still waits for a decision.`;
  const isNew =
    (does?.to === "Allergies" || does?.to === "Problems" || does?.to === "Medications") && does.item.Do === "Add";
  return `${said} isn't ticked: ${isNew ? "the chart won't have it." : "the chart stays as it is."}`;
}

type Waiting = { row: Row; body: Schemas["InsPendingToCreate"] };
type Message =
  | { is: "refused"; text: string }
  /** Nobody knows whether it was saved. Retry finds out, and nothing else can be done before. */
  | { is: "open"; text: string }
  /** A name is in the practice's list, and the chart's entry isn't it yet. One can try that again, or leave it. */
  | { is: "half"; text: string };

/** What a sheet and an eForm each have of their own. */
export interface Source<A extends Around> {
  form: { SheetNum: number } | { EFormNum: number };
  /** Where the form itself opens. */
  address: string;
  rowsOf: (around: A, edits?: Edits) => Row[];
  bodyOf: (rows: readonly Row[], around: A, how: { isDone: boolean }) => Schemas["PatientFormImport"];
  /** What is saved by itself, before the rest. */
  pendingOf?: (rows: readonly Row[]) => readonly Waiting[];
}
type Sent = Parameters<ReturnType<typeof useSave<"importPatientForm">>["save"]>;

export function ImportAnswers<A extends Around>({
  PatNum,
  onClose,
  around,
  about,
  source,
}: {
  PatNum: number;
  onClose: () => void;
  around: A;
  about: string;
  /** The same one as long as the page is there. */
  source: Source<A>;
}) {
  const memory = useQueryClient();
  const tell = useTell();
  const question = useAsk();
  const { may } = useRights();
  const { save, isSaving } = useSave("importPatientForm", { hasOwnRule: true });
  const adding = useSave("createInsPending", { hasOwnRule: true });
  const listing = useToList();
  const [edits, setEdits] = useState<Edits>({});
  const [changing, setChanging] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [isInsuranceDone, setInsuranceDone] = useState(false);
  const [isLooking, setLooking] = useState(false);
  /** What nobody knows of, and what is to go after it. */
  const lost = useRef<{ listed?: readonly ToList[]; pending: readonly Waiting[]; form: Sent } | null>(null);
  const rows = useMemo(() => source.rowsOf(around, edits), [source, around, edits]);
  /**
   * The chart beside which somebody decides. It is read anew by itself when a colleague changes something, and then the lines show that; but nobody
   * may have noticed, so it is said before anything of it is written over. None: what shows is one's own doing, or was just said.
   */
  const seen = useRef<A["chart"] | null>(around.chart);
  useEffect(() => {
    seen.current ??= around.chart;
  }, [around.chart]);

  // As the form came, whatever somebody has ticked since.
  const compared = useMemo(() => toCompare(source.rowsOf(around), around.chart), [source, around]);

  /** As it stands now: another tick, and it may be gone. */
  const mixed = mixedOf(rows, around.chart);

  const isHalf = message?.is === "half";
  const isOpen = message?.is === "open" || isHalf;
  const isBusy = isSaving || adding.isSaving || listing.isSaving || isLooking;
  useUnsaved(Object.keys(edits).length > 0 || isOpen);

  const count = rows.filter(isNew).length;
  const isFaulty = rows.some((row) => row.isTicked && row.fault);
  /** What is set to go to the pending insurance needs nobody's word. */
  const hasInsurance = insuranceLeft(rows);
  const isDone = !hasInsurance || isInsuranceDone;
  const archived =
    !may("ArchivedPatientEdit") &&
    around.chart.Members.some(({ PatStatus }) => PatStatus === "Archived") &&
    rows.some(({ kind, isTicked }) => kind === "family" && isTicked);

  const edit = (key: string, change: Edits[string]) => {
    setMessage(null);
    setEdits((now) => ({ ...now, [key]: { ...now[key], ...change } }));
  };
  const chartOf = { Path: { PatNum }, Query: source.form };
  const readAnew = () => {
    seen.current = null;
    void memory.invalidateQueries({ queryKey: ["getPatientFormImport", chartOf], exact: true });
  };
  const refuse = (error: unknown, start = "Nothing was imported.") => {
    const { title: what, text } = troubleOf(error);
    setMessage({ is: "refused", text: `${start} ${[what, text].filter(Boolean).join(". ")}` });
  };
  /** The lines begin again with what the chart has now: what has arrived is no news then. */
  const beginAgain = () => {
    setEdits({});
    setChanging(null);
    readAnew();
    void memory.invalidateQueries({ queryKey: ["getPatientForms", listOf(PatNum).inputs], exact: true });
    setMessage({
      is: "refused",
      text: "It may have been imported. The lines show what the chart has now: look at them before you import again.",
    });
  };
  const noAnswerYet = () =>
    setMessage({ is: "open", text: "The server hasn't answered. It may be imported already: Retry finds out." });
  const noAnswer = (pending: readonly Waiting[], form: Sent) => {
    lost.current = { pending, form };
    noAnswerYet();
  };

  /** The names for the practice's list go first, one after the other, and then the rest. */
  const sendListed = async (listed: readonly ToList[], pending: readonly Waiting[], form: Sent): Promise<void> => {
    const wasLost = message?.is === "open";
    for (const [at, one] of listed.entries()) {
      const answer = await listing.toList(one, at === 0 && wasLost);
      if (answer.is === "done") continue;
      if (answer.is === "refused") {
        lost.current = null;
        return setMessage({
          is: "refused",
          text: `“${one.name}” was not added to the practice's list, and nothing else was imported. ${answer.why}`,
        });
      }
      lost.current = { listed: [answer.left, ...listed.slice(at + 1)], pending, form };
      if (answer.is === "open") return noAnswerYet();
      return setMessage({
        is: "half",
        text: `“${one.name}” is in the practice's list now, and the chart still has it as “Other”, in the patient's own words. ${answer.why} The rest isn't imported yet.`,
      });
    }
    lost.current = null;
    setMessage(null);
    return send(pending, form);
  };
  const again = (leavesFirst = false) => {
    if (!lost.current) return;
    const { listed = [], pending, form } = lost.current;
    void (listed.length > 0 ? sendListed(listed.slice(leavesFirst ? 1 : 0), pending, form) : send(pending, form));
  };

  /** One after the other. What is done isn't sent again, and what was lost goes first, as it was. */
  const send = async (pending: readonly Waiting[], form: Sent, hasAdded = false): Promise<void> => {
    const wasLost = lost.current !== null;
    const [first, ...others] = pending;
    if (first) {
      const answer = await adding.save({ Body: first.body });
      const is = answer.ok ? "done" : wentWrong(answer.error, wasLost);
      if (is === "open") return noAnswer(pending, form);
      lost.current = null;
      if (is === "look") return beginAgain();
      // The patient has it already: that is as good as added.
      const isThere = !answer.ok && answer.error instanceof ApiError && answer.error.status === 409;
      if (!answer.ok && !isThere) {
        if (hasAdded) readAnew();
        return refuse(answer.error, `${first.row.name} was not added, and the rest waits.`);
      }
      return send(others, form, true);
    }
    const answer = await save(...form);
    if (answer.ok) {
      lost.current = null;
      const leftOut = answer.data.Health?.NotImported ?? [];
      const kept = keptBy(answer.data, around.chart.Members);
      if (leftOut.length > 0)
        tell({ kind: "warning", text: [`Imported, but for: ${leftOut.join(" ")}`, kept].filter(Boolean).join("\n") });
      else if (kept) tell({ kind: "warning", text: `Imported. ${kept}` });
      else tell({ kind: "done", text: "Imported" });
      return onClose();
    }
    const is = wentWrong(answer.error, wasLost);
    if (is === "open") return noAnswer([], form);
    lost.current = null;
    if (is === "look") return beginAgain();
    // The insurance stands in the chart already, so the lines have to know of it.
    if (hasAdded) readAnew();
    return refuse(answer.error, hasAdded ? "The insurance was added, and the rest was not imported." : undefined);
  };

  const importNow = async () => {
    if (isBusy || isOpen) return;
    if (isFaulty) {
      setMessage({ is: "refused", text: "Please fix data entry errors first." });
      return;
    }
    const stops = stopsOf(rows);
    if (stops.length > 0) {
      const isYes = await question({
        title: stops.length === 1 ? "Make it inactive?" : `Make ${stops.length} entries inactive?`,
        text: (
          <>
            {stoppedByNone(stops).map((why) => (
              <p key={why}>{why}</p>
            ))}
            <ul className={styles.stops}>
              {stops.map(({ key, name, section }) => (
                <li key={key}>
                  <strong>{name}</strong>
                  {` becomes inactive in the chart (${section}).`}
                </li>
              ))}
            </ul>
          </>
        ),
        yes: "Import, and make inactive",
        isDanger: true,
      });
      if (!isYes) return;
    }
    const against = againstNone(rows);
    if (against.length > 0) {
      const isYes = await question({
        title: "Is the form wrong?",
        text: against.map((sentence) => <p key={sentence}>{sentence}</p>),
        yes: "Yes, the form is wrong",
        no: "Go back",
        isCareful: true,
      });
      if (!isYes) return;
    }
    // Nobody finds out later that an allergy was on the form and isn't in the chart.
    const left = leftOutIn(rows, edits);
    if (left.length > 0) {
      const one = left.length === 1;
      const areNames = left.every(({ unlisted }) => unlisted && !unlisted.inChart);
      const isYes = await question({
        title: areNames
          ? one
            ? "Leave this name out?"
            : `Leave ${left.length} names out?`
          : one
            ? "One answer isn't decided"
            : `${left.length} answers aren't decided`,
        text: (
          <ul className={styles.stops}>
            {left.map((row) => (
              <li key={row.key}>
                <strong>{row.name}</strong>
                {leftWords(row)}
              </li>
            ))}
          </ul>
        ),
        yes: areNames ? "Import without it" : count === 0 ? "Mark as imported all the same" : "Import the others",
        no: "Go back",
        isCareful: true,
      });
      if (!isYes) return;
    }
    const also = writtenTooOf(rows);
    if (also.length > 0) {
      const isYes = await question({
        title: "The patient also wrote",
        text: (
          <>
            <ul className={styles.stops}>
              {also.map(({ key, name, given }) => (
                <li key={key}>
                  {`${name}${/[:?]$/.test(name) ? "" : ":"} `}
                  <strong>{`“${given}”`}</strong>
                </li>
              ))}
            </ul>
            <p>None of it goes into the chart by itself, and nobody is told of it once the form is imported.</p>
          </>
        ),
        yes: count === 0 ? "I've read it: mark as imported" : "I've read it: import",
        no: "Go back",
        isCareful: true,
      });
      if (!isYes) return;
    }
    setMessage(null);
    setChanging(null);
    setLooking(true);
    try {
      // What a colleague has changed since it was read isn't written over unseen.
      const { data } = await ask("getPatientFormImport", chartOf);
      const began = source.rowsOf({ ...around, chart: seen.current ?? around.chart }, edits);
      const others = changedSince(began, source.rowsOf({ ...around, chart: data }, edits));
      if (others.length > 0) {
        readAnew();
        seen.current = data;
        const names = others.map(({ name }) => name).join(", ");
        setMessage({
          is: "refused",
          text: `Nothing was imported. Somebody else has changed this meanwhile: ${names}. Look at it, and import again.`,
        });
        return;
      }
    } catch (error) {
      refuse(error);
      return;
    } finally {
      setLooking(false);
    }
    const Body = source.bodyOf(rows, around, { isDone });
    await sendListed(toListOf(rows), source.pendingOf?.(rows) ?? [], [
      { Path: { PatNum }, Body },
      { screens: [listOf(PatNum)] },
    ]);
  };

  const sections = [...new Set(rows.map(({ section }) => section))];
  const isAnyToDo = count > 0 || isDone;
  return (
    <Shell
      about={about}
      PatNum={PatNum}
      actions={
        <>
          <Button onPress={() => window.open(source.address, "_blank", "noopener")}>Show form</Button>
          <Button
            kind="primary"
            busy={isBusy}
            why={
              isOpen
                ? isHalf
                  ? "Decide first about the name in the practice's list."
                  : "Find out first whether it is imported: Retry."
                : isAnyToDo
                  ? undefined
                  : "No rows are set for import."
            }
            onPress={() => void importNow()}
          >
            {count === 0 ? "Mark as imported" : count === 1 ? "Import 1 answer" : `Import ${count} answers`}
          </Button>
        </>
      }
    >
      <div className={styles.bars}>
        {message && (
          <Bar
            kind={isOpen ? "warning" : "danger"}
            {...(isOpen
              ? {
                  actions: (
                    <>
                      <Button busy={isBusy} onPress={() => again()}>
                        Retry
                      </Button>
                      {isHalf && (
                        <Button busy={isBusy} onPress={() => again(true)}>
                          Leave it as “Other”
                        </Button>
                      )}
                    </>
                  ),
                }
              : { onClose: () => setMessage(null) })}
          >
            {message.text}
          </Bar>
        )}
        {compared.length > 0 && (
          <Bar kind={mixed.length > 0 ? "warning" : "info"}>
            {`To be compared with the chart: ${compared.join(", ")}.`}
            {mixed.length > 0 && (
              <strong> Old parts would stay beside new ones: it says which at the lines below.</strong>
            )}
          </Bar>
        )}
        {archived && <Bar kind="info">Archived patients in the family will not be updated.</Bar>}
        {hasInsurance && (
          <Bar
            kind="info"
            actions={
              <CheckField
                label="The insurance is done"
                checked={isInsuranceDone}
                onChange={setInsuranceDone}
                readOnly={isOpen}
              />
            }
          >
            The form has insurance that the chart doesn't have, and it isn't set for import. Until it is done, the form
            stays among those to import.
          </Bar>
        )}
      </div>
      <Cards cards={around.chart.InsuranceCards} />
      {rows.length === 0 ? (
        <Empty title="Nothing on this form can be imported">
          <p>None of its fields belongs to the chart.</p>
        </Empty>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: what is scrolled has to be reached by key
        <section className={styles.frame} aria-label="Answers of the form" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Field</th>
                <th scope="col">Current Value</th>
                <th scope="col">Entered Value</th>
                <th scope="col">Import Value</th>
                <th scope="col">Do Import</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((section) => (
                <Fragment key={section}>
                  <tr className={styles.section}>
                    <th scope="colgroup" colSpan={5}>
                      {section}
                    </th>
                  </tr>
                  {rows
                    .filter((row) => row.section === section)
                    .map((row) => (
                      <Fragment key={row.key}>
                        {mixed
                          .filter(({ above }) => above === row.key)
                          .map(({ text }) => (
                            <tr key={text} className={styles.mixed}>
                              <td colSpan={5}>
                                <span>{text}</span>
                              </td>
                            </tr>
                          ))}
                        <Line
                          row={row}
                          around={around}
                          PatNum={PatNum}
                          isShut={isOpen || isBusy}
                          isChanging={changing === row.key}
                          onChanging={(isOn) => setChanging(isOn ? row.key : null)}
                          onEdit={(change) => edit(row.key, change)}
                        />
                      </Fragment>
                    ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </Shell>
  );
}

const none = <span className={styles.none}>None</span>;

function Line({
  row,
  around,
  PatNum,
  isShut,
  isChanging,
  onChanging,
  onEdit,
}: {
  row: Row;
  around: Around;
  PatNum: number;
  isShut: boolean;
  isChanging: boolean;
  onChanging: (isOn: boolean) => void;
  onEdit: (change: Edits[string]) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const wasChanging = useRef(false);
  const { name, kind, nowText, given, valueText, isTicked, why, fault, hint, unlisted, question } = row;
  const isFixed = kind === "shown" || kind === "family" || kind === "act";
  // The keyboard comes back to where it was.
  useEffect(() => {
    if (wasChanging.current && !isChanging) button.current?.focus();
    wasChanging.current = isChanging;
  }, [isChanging]);
  const isPicked = kind === "medication" || kind === "referral" || kind === "relation";
  return (
    <tr className={isNew(row) ? styles.ticked : undefined}>
      <th scope="row">{name}</th>
      <td>{row.masked ? <Masked field={row.masked} text={nowText} PatNum={PatNum} /> : nowText || none}</td>
      <td>
        {given === null ? <span className={styles.none}>Not asked</span> : given || none}
        {question && <span className={styles.question}>{question}</span>}
      </td>
      <td>
        {isFixed ? (
          valueText
        ) : isChanging && !isShut ? (
          <ValueField
            row={row}
            around={around}
            onDone={(value) => {
              if (value !== null) onEdit({ value, isTicked: undefined });
              onChanging(false);
            }}
          />
        ) : (
          <button
            ref={button}
            type="button"
            className={`${styles.value} ${isNew(row) ? styles.isNew : ""} ${fault ? styles.fault : ""}`}
            aria-disabled={isShut || undefined}
            onClick={() => !isShut && onChanging(true)}
          >
            <span className="only-read">{`Change ${name}: `}</span>
            {valueText || (isPicked && given ? <span className={styles.choose}>Choose</span> : none)}
          </button>
        )}
        {(hint || (kind === "shown" && why)) && <p className={styles.hint}>{hint ?? why}</p>}
        {unlisted && (
          <>
            <p className={styles.hint}>{unlistedText(unlisted)}</p>
            <label className={styles.toList}>
              <input
                type="checkbox"
                aria-disabled={isShut || undefined}
                checked={unlisted.toList}
                onChange={(event) => !isShut && onEdit({ toList: event.target.checked })}
              />
              <span>
                Add this name to the practice's list<span className="only-read">{`: ${name}`}</span>
              </span>
            </label>
          </>
        )}
      </td>
      <td className={styles.box}>
        {kind !== "shown" && (
          <label>
            <span className="only-read">{`Import ${name}`}</span>
            <input
              type="checkbox"
              aria-disabled={why || isShut ? true : undefined}
              title={why}
              checked={isTicked}
              onChange={(event) => !why && !isShut && onEdit({ isTicked: event.target.checked })}
            />
          </label>
        )}
      </td>
    </tr>
  );
}

const views = {
  SSN: { permission: "PatientSSNView", word: "SSN" },
  Birthdate: { permission: "PatientDOBView", word: "birthdate" },
} as const;

/** Masked until somebody who may asks for it. Each look is an entry in the security log, which the API writes. */
function Masked({ field, text, PatNum }: { field: keyof typeof views; text: string; PatNum: number }) {
  const tell = useTell();
  const { may } = useRights();
  const { save, isSaving } = useSave("showPatientField");
  const [seen, setSeen] = useState<string | null>(null);
  const view = async () => {
    const answer = await save({ Path: { PatNum }, Body: { Field: field, Place: "FormImport" } });
    if (answer.ok) setSeen(field === "SSN" ? (answer.data.SSN ?? "") : shortDate(answer.data.Birthdate));
    else {
      const { title: what, text: more } = troubleOf(answer.error);
      tell({ kind: "danger", text: [what, more].filter(Boolean).join(". ") });
    }
  };
  return (
    <span className={styles.masked}>
      {seen ?? text}
      {may(views[field].permission) && (
        <Button kind="subtle" busy={isSaving} onPress={() => (seen === null ? void view() : setSeen(null))}>
          {seen === null ? "View" : "Hide"}
          <span className="only-read">{` ${views[field].word}`}</span>
        </Button>
      )}
    </span>
  );
}
