// SPDX-License-Identifier: AGPL-3.0-or-later
// Fills a form: a stored one, a new one from its layout, or one copied from another (docs/pages/form-fill.md). The patient is opened first.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ApiError, ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useInPractice, useTimeAt } from "../../../app/clock";
import { handedText, withBody } from "../../../app/letters/body";
import { type Lists, useLists } from "../../../app/lists";
import { anyModule, blockedOpening, useOpening } from "../../../app/opening";
import { troubleOf } from "../../../app/problems";
import { useWhose } from "../../../app/whose";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Empty, Failed, Loading } from "../../../ui/States";
import { notYet } from "../later";
import { refusedText } from "../reading";
import { patientIn, type Wanted, wantedIn } from "./address";
import { type AutoNotes, copyOf, newSheet, type Opened, openedOf } from "./draft";
import styles from "./Fill.module.css";
import { forget, type Handed, handedOver } from "./handed";
import { SheetFill } from "./SheetFill";
import { asNobody, screeningIn } from "./screening";

const title = "Fill a form";

function Words({ heading, children }: { heading: string; children?: ReactNode }) {
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Empty title={heading}>{children}</Empty>
    </div>
  );
}

export function FillForm({ number }: PageProps) {
  const [address] = useAddress();
  const wanted = wantedIn(number, address);
  if (!wanted)
    return (
      <Words heading="No form is chosen">
        <p>Open one from the patient's Forms.</p>
      </Words>
    );
  const PatNum = patientIn(address);
  return <Form key={JSON.stringify([wanted, PatNum])} wanted={wanted} PatNum={PatNum} />;
}

interface Given {
  wanted: NonNullable<Wanted>;
}

/** A new sheet that was saved a moment ago and goes on under its number: nobody has left it, so nobody opens it again. */
function Form({ PatNum, wanted }: Given & { PatNum: number | null }) {
  const memory = useQueryClient();
  const [handed] = useState(() => (wanted.is === "sheet" ? handedOver(memory, wanted.SheetNum) : null));
  useEffect(() => forget(memory), [memory]);
  if (handed) return <GoesOn {...handed} />;
  return <Whose PatNum={PatNum} wanted={wanted} />;
}

function GoesOn({ opened, next, isCopyDue }: Handed) {
  const { lists, error, refetch } = useLists(...needed);
  useWhose(opened.head.PatNum, "patient-forms");
  if (error) return <Refused error={error} onRetry={refetch} />;
  return lists ? <SheetFill start={opened} lists={lists} isMadeHere next={next} isCopyDue={isCopyDue} /> : <Loading />;
}

const needed = ["AutoNotes", "Defs", "Prefs", "SheetDefs", "Userods"] as const;

/** Reads something once, and again only when somebody asks for it: what one types on must not change below the hands. */
function useOnce<T>(load: ((signal: AbortSignal) => Promise<T>) | null) {
  const [state, setState] = useState<{ value: T } | { error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const now = useRef(load);
  now.current = load;
  const isOn = load !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is another read
  useEffect(() => {
    if (!isOn) return;
    const stop = new AbortController();
    setState(null);
    now.current?.(stop.signal).then(
      (value) => !stop.signal.aborted && setState({ value }),
      (error: unknown) => !stop.signal.aborted && setState({ error }),
    );
    return () => stop.abort();
  }, [isOn, attempt]);
  return {
    value: state && "value" in state ? state.value : null,
    error: state && "error" in state ? state.error : null,
    retry: () => setAttempt((count) => count + 1),
  };
}

function Refused({ error, onRetry, isOfForm = false }: { error: unknown; onRetry: () => void; isOfForm?: boolean }) {
  const isGone = isOfForm && error instanceof ApiError && error.status === 404;
  const refusal = isGone
    ? { title: "There is no such form", text: "It may have been deleted, or the number in the address is wrong." }
    : refusedText(error);
  if (refusal) return <Words heading={refusal.title}>{<p>{refusal.text}</p>}</Words>;
  const trouble = troubleOf(error);
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Failed title={trouble.title} request={trouble.request} onRetry={onRetry}>
        <p>{trouble.text}</p>
      </Failed>
    </div>
  );
}

/** Without the patient in the address, as in an old link, the form itself says whose it is. Nothing of it shows before the patient is open. */
function Whose({ PatNum, wanted }: Given & { PatNum: number | null }) {
  const SheetNum = wanted.is === "sheet" ? wanted.SheetNum : 0;
  const isAsked = PatNum === null && SheetNum > 0;
  const { value, error, retry } = useOnce(
    isAsked ? async (signal) => (await ask("getSheet", { Path: { SheetNum } }, { signal })).data : null,
  );
  if (PatNum !== null) return <OfPatient PatNum={PatNum} wanted={wanted} />;
  // A new one without a patient: somebody is screened without a name.
  if (!isAsked) return <Start PatNum={null} wanted={wanted} />;
  if (error) return <Refused error={error} onRetry={retry} isOfForm />;
  if (!value) return <Loading />;
  // A label of a carrier is nobody's.
  return value.PatNum ? <OfPatient PatNum={value.PatNum} wanted={wanted} /> : <Start PatNum={null} wanted={wanted} />;
}

function OfPatient({ PatNum, ...given }: Given & { PatNum: number }) {
  const { isOpen, blocked, error, retry } = useOpening(PatNum, anyModule);
  useWhose(PatNum, "patient-forms");
  if (blocked) {
    const { title, text } = blockedOpening(blocked);
    return (
      <Words heading={title}>
        <p>{text}</p>
      </Words>
    );
  }
  if (error) return <Refused error={error} onRetry={retry} />;
  return isOpen ? <Start PatNum={PatNum} {...given} /> : <Loading />;
}

/** What the page begins with. */
async function begin(
  wanted: NonNullable<Wanted>,
  now: string,
  notes: AutoNotes,
  layouts: Lists<"SheetDefs">["SheetDefs"],
  signal: AbortSignal,
): Promise<Opened> {
  const whole = async (SheetNum: number) => ask("getSheetWhole", { Path: { SheetNum } }, { signal });
  const fill = async (Body: Parameters<typeof ask<"fillSheet">>[1]["Body"]) =>
    newSheet((await ask("fillSheet", { Body }, { signal })).data, notes);
  if (wanted.is === "sheet") {
    const { data, etag } = await whole(wanted.SheetNum);
    return openedOf(data, etag, notes);
  }
  if (wanted.is === "new sheet" && wanted.body) {
    const text = handedText(wanted.body);
    if (text === null) throw new NoText();
    const { data } = await ask("fillSheet", { Body: wanted.fill }, { signal });
    return { ...newSheet(withBody(data, text), notes), isWritten: true };
  }
  if (wanted.is === "new sheet") {
    const filled = await fill(wanted.fill);
    return wanted.fill.ScreenGroupNum && !wanted.fill.PatNum ? asNobody(filled) : filled;
  }
  if (wanted.is !== "copied sheet") throw new Error("An eForm is no sheet");
  const { data } = await whole(wanted.SheetNum);
  if (!wanted.isPreFill) return copyOf(data, now, notes);
  const { PatNum, SheetType } = data.Sheet;
  const SheetDefNum = wanted.SheetDefNum ?? data.Sheet.SheetDefNum;
  if (!SheetDefNum || !PatNum || !layouts.some((one) => one.SheetDefNum === SheetDefNum))
    throw new NoLayout(SheetType, wanted.SheetNum);
  const opened = await fill({ SheetDefNum, PatNum, FromSheetNum: wanted.SheetNum });
  return { ...opened, from: { SheetNum: wanted.SheetNum, IsPreFill: true } };
}

/** The layout from which the earlier form was made isn't there any more. */
class NoLayout extends Error {
  readonly SheetType;
  readonly from;
  constructor(SheetType: Schemas["Sheet"]["SheetType"], from: number) {
    super();
    this.SheetType = SheetType;
    this.from = from;
  }
}
/** The page was loaded anew, and the text of the letter was in its memory alone. */
class NoText extends Error {}

function Start({ PatNum, wanted }: Given & { PatNum: number | null }) {
  const { lists, error: listError, refetch } = useLists(...needed);
  const at = useTimeAt();
  const inPractice = useInPractice();
  const { history } = useRouter();
  const [address] = useAddress();
  const screening = screeningIn(address);
  const isForm = wanted.is !== "eForm" && wanted.is !== "new eForm";
  const { value, error, retry } = useOnce(
    isForm && lists
      ? (signal) => {
          const { day, minutes } = inPractice(Date.now());
          const notes = new Map(lists.AutoNotes.map((one) => [one.AutoNoteNum, one.MainText]));
          return begin(wanted, at(day, minutes), notes, lists.SheetDefs, signal);
        }
      : null,
  );
  /** The address names another patient than the form does: then that one is opened, before anything of it shows. */
  const other = value?.SheetNum && value.head.PatNum && value.head.PatNum !== PatNum ? value : null;
  useEffect(() => {
    if (other) history.replace(`/forms/${other.SheetNum}?PatNum=${other.head.PatNum}`);
  }, [other, history]);
  if (!isForm)
    return (
      <Words heading="eForms can't be filled here yet">
        <p>{notYet}</p>
      </Words>
    );
  if (error instanceof NoLayout) {
    const others = (lists?.SheetDefs ?? [])
      .filter((one) => one.SheetType === error.SheetType)
      .sort((one, other) => one.Description.localeCompare(other.Description, "en-US", { sensitivity: "base" }));
    return (
      <Words heading="The layout of this form is gone">
        <p>
          {others.length > 0
            ? "Choose another one to fill from the patient's record. Copy takes over the answers as they are."
            : "So it can't be filled anew. Copy takes over its answers as they are."}
        </p>
        {others.length > 0 && (
          <ul className={styles.layouts} aria-label="Layouts">
            {others.map(({ SheetDefNum, Description }) => (
              <li key={SheetDefNum}>
                <Button
                  onPress={() =>
                    history.replace(
                      `/forms/0?PatNum=${PatNum}&From=${error.from}&How=prefill&SheetDefNum=${SheetDefNum}`,
                    )
                  }
                >
                  {Description}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Words>
    );
  }
  if (error instanceof NoText)
    return (
      <Words heading="The text of this letter isn't here any more">
        <p>It was kept nowhere before the letter is saved. Write it again where you wrote it.</p>
      </Words>
    );
  if (error ?? listError) return <Refused error={error ?? listError} onRetry={error ? retry : refetch} isOfForm />;
  if (!value || !lists || other) return <Loading>Reading the form</Loading>;
  return <SheetFill start={value} lists={lists} screening={screening} />;
}
