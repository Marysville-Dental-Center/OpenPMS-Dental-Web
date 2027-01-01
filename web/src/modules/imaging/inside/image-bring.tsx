// SPDX-License-Identifier: AGPL-3.0-or-later
// For a page of another module whose files go among a patient's images, as those of an e-mail do (docs/pages/image-import.md):
//
//     <Inside id="image-bring" PatNum={912} files={[{ file, name: "Referral.pdf", date: "2027-01-01T09:15:00-08:00" }]}
//       onDone={(there) => ...} onCancel={() => ...} />
//
// The files are those of the moment when it opens. Who takes it away while one is on its way is told by a notice how that one ended.
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useInPractice, useTimeAt } from "../../../app/clock";
import { useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { shortDate } from "../../../ui/dates";
import { CheckField, TextField } from "../../../ui/Field";
import { Status } from "../../../ui/Mark";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading } from "../../../ui/States";
import { categoryForNew, type Lists } from "../categories";
import { stopQuestion, wordsOf } from "../fileWords";
import { sizeWords } from "../Item";
import { type Checked, LONGEST } from "../incoming";
import { type Batch, type FileState, filesWords, good, isOnWay, isToRetry, useImport } from "../useImport";
import { WithLists } from "../WithLists";
import { useWho } from "../who";
import styles from "./image-bring.module.css";

export interface FileToBring {
  file: File;
  /** As its sender named it. Without its ending it is the description, until somebody writes another one. */
  name: string;
  /** When it came, as the API writes times. */
  date: string;
}
export interface FileThere extends FileToBring {
  DocNum: number;
}
export interface ImageBringProps {
  PatNum: number;
  files: readonly FileToBring[];
  /** Somebody has closed it, and these came in. */
  onDone: (there: readonly FileThere[]) => void;
  /** Somebody has closed it, and none came in. */
  onCancel: () => void;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "image-bring": ImageBringProps;
  }
}

/** Another patient begins anew: nothing that was meant for one goes to the other. */
export default function ImageBring(given: ImageBringProps) {
  return <WithLists key={given.PatNum}>{(lists) => <Begun {...given} lists={lists} />}</WithLists>;
}

function Begun({ lists, ...given }: ImageBringProps & { lists: Lists }) {
  const { PatNum, files } = given;
  const importer = useImport(PatNum);
  const [began, setBegan] = useState<{ batch: Batch; files: readonly FileToBring[] } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, with what it was given then
  useEffect(() => {
    let batch: Batch | null = null;
    let isGone = false;
    queueMicrotask(() => {
      if (isGone) return;
      const named = files.map(({ file, name, date }) => {
        const at = Date.parse(date);
        return { file: new File([file], name, { lastModified: Number.isNaN(at) ? file.lastModified : at }) };
      });
      const into = { category: categoryForNew(undefined, lists) };
      const nothing = () => {};
      const order = { given: named, into, isAtOnce: false, byContent: true };
      batch = importer({ ...order, onAlone: nothing, onLast: nothing, onTakenBack: nothing });
      if (!batch) return;
      // It stands in the page and not in the panel beside it, so it counts as open as long as it is here, and a panel that opens there takes nothing from it.
      batch.panels += 1;
      setBegan({ batch, files });
      batch.begin();
    });
    return () => {
      isGone = true;
      batch?.leave();
    };
  }, []);
  return began ? <Bring {...given} {...began} lists={lists} /> : <Loading />;
}

interface Edits {
  /** Whether one goes, by its place, where somebody has said so. Else pictures and PDFs do. */
  ticks: ReadonlyMap<number, boolean>;
  /** Dates that can't be read, by the places of their files. */
  faults: ReadonlyMap<number, string>;
  isTyped: boolean;
}

function Bring({
  PatNum,
  files: given,
  batch,
  lists,
  onDone,
  onCancel,
}: ImageBringProps & { batch: Batch; lists: Lists }) {
  const ask = useAsk();
  const who = useWho(PatNum);
  const mayCreate = useRights().missing("ImageCreate");
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const now = useSyncExternalStore(batch.subscribe, batch.shown);
  const [{ ticks, faults, isTyped }, setEdits] = useState<Edits>({
    ticks: new Map(),
    faults: new Map(),
    isTyped: false,
  });
  const isIn = (at: number) => ticks.get(at) ?? (now.is === "read" && now.files[at]?.isUsual === true);
  const states = now.is === "read" ? now.states : [];
  useUnsaved(isTyped && now.is === "read" && good(now.files).some((at) => states[at]?.is === "here" && isIn(at)));
  /** Two presses in a row ask and answer once. */
  const isClosing = useRef(false);

  if (now.is !== "read") {
    const trouble = now.is === "unread" ? troubleOf(now.error) : null;
    if (!trouble) return <Loading />;
    return (
      <div className={styles.whole}>
        <Failed title={trouble.title} request={trouble.request} onRetry={batch.read}>
          <p>Nothing was imported. {trouble.text}</p>
        </Failed>
        <div className={styles.buttons}>
          <Button onPress={onCancel}>Cancel</Button>
        </div>
      </div>
    );
  }

  const { files, category, store, why } = now;
  const open = good(files).filter((at) => states[at]?.is === "here");
  const toGo = open.filter(isIn);
  const again = states.flatMap((one, at) => (isToRetry(one) ? [at] : []));
  const isBusy = states.some(isOnWay);
  const count = (is: FileState["is"]) => states.filter((one) => one.is === is).length;
  const progress = [
    `${count("there")} of ${filesWords(files.length)} ${count("there") === 1 ? "is" : "are"} there`,
    count("failed") > 0 && `${count("failed")} failed`,
    count("taken") > 0 && `${count("taken")} taken back`,
  ];

  const close = async () => {
    if (isClosing.current) return;
    isClosing.current = true;
    const question = stopQuestion(states);
    const isLeft = !question || (await ask(question));
    isClosing.current = false;
    if (!isLeft) return;
    // As it is now: one may have come in while the question stood there.
    const last = batch.shown();
    const there = (last.is === "read" ? last.states : []).flatMap((state, at) => {
      const one = given[at];
      return state.is === "there" && one ? [{ ...one, DocNum: state.docNum }] : [];
    });
    if (there.length > 0) onDone(there);
    else onCancel();
  };
  const takeBack = async (at: number) => {
    const name = files[at]?.file.name;
    const text = `It is deleted from the images of ${who}, and its file with it. Where it came from it stays.`;
    if (await ask({ title: `Take "${name}" back?`, text, yes: "Take back", no: "Keep it", isDanger: true }))
      await batch.takeBack(at);
  };
  const tick = (at: number, goes: boolean) =>
    setEdits((before) => {
      // Its fields go with the tick, and what couldn't be read in them too.
      const faults = new Map(before.faults);
      faults.delete(at);
      return { ...before, ticks: new Map(before.ticks).set(at, goes), faults };
    });
  const setDay = (at: number, day: Day | null, fault: string | null) => {
    const before = files[at]?.date;
    if (day && before) batch.change(at, { date: timeAt(day, inPractice(before).minutes) });
    setEdits((edits) => {
      const next = new Map(edits.faults);
      const wrong = fault ?? (day ? null : "Enter a date.");
      if (wrong) next.set(at, wrong);
      else next.delete(at);
      return { ...edits, faults: next, isTyped: true };
    });
  };
  const setDescription = (at: number, description: string) => {
    batch.change(at, { description });
    setEdits((edits) => ({ ...edits, isTyped: true }));
  };
  const reason =
    why ??
    (toGo.length === 0
      ? "Tick a file first."
      : toGo.some((at) => faults.has(at))
        ? "The date of a file can't be read."
        : undefined);

  return (
    <div className={styles.whole}>
      <p className={styles.about}>{`For ${who}.`}</p>
      {why ? (
        <Bar kind="danger">{why}</Bar>
      ) : (
        store.isAway &&
        open.length > 0 && <Bar kind="warning">The server didn't reach the practice's files when it last looked.</Bar>
      )}
      {open.length > 0 && !isBusy && (
        <PickField
          label="Category"
          value={category?.DefNum ?? null}
          choices={lists.categories
            .filter((one) => !one.IsHidden)
            .map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
          onChange={(number) => {
            const to = lists.categories.find(({ DefNum }) => DefNum === number);
            if (to) batch.setCategory(to);
          }}
        />
      )}
      {/* Always there, so that what comes into it is read out. */}
      <p className={styles.about} role="status">
        {states.some(({ is }) => is !== "here") && progress.filter(Boolean).join(", ")}
      </p>
      <ul className={styles.files}>
        {files.map((one, at) => {
          const state = states[at] ?? { is: "here" };
          return (
            <Line
              // biome-ignore lint/suspicious/noArrayIndexKey: the lines stay as they are, and two may have the same name
              key={at}
              one={one}
              state={state}
              day={inPractice(one.date).day}
              isIn={isIn(at)}
              isOpen={state.is === "here" && !one.fault && !isBusy}
              onTick={(goes) => tick(at, goes)}
              onDay={(day, fault) => setDay(at, day, fault)}
              onDescription={(text) => setDescription(at, text)}
              onAgain={() => batch.send([at])}
              onTakeBack={() => void takeBack(at)}
            />
          );
        })}
      </ul>
      <div className={styles.buttons}>
        {open.length > 0 && !isBusy && (
          <Button kind="primary" {...mayCreate} {...(reason && { why: reason })} onPress={() => batch.send(toGo)}>
            {toGo.length === 0 ? "Import" : `Import ${filesWords(toGo.length)}`}
          </Button>
        )}
        {again.length > 1 && !isBusy && (
          <Button onPress={() => batch.send(again)}>{`Try the ${again.length} that failed again`}</Button>
        )}
        <Button onPress={() => void close()}>{count("there") > 0 ? "Done" : "Cancel"}</Button>
      </div>
    </div>
  );
}

function Line({
  one,
  state,
  day,
  isIn,
  isOpen,
  onTick,
  onDay,
  onDescription,
  onAgain,
  onTakeBack,
}: {
  one: Checked;
  state: FileState;
  day: Day;
  isIn: boolean;
  /** It can still be ticked and changed. */
  isOpen: boolean;
  onTick: (isIn: boolean) => void;
  onDay: (day: Day | null, fault: string | null) => void;
  onDescription: (text: string) => void;
  onAgain: () => void;
  onTakeBack: () => void;
}) {
  const { file, kind, description = "", isUsual } = one;
  const { status, why } = wordsOf(one, state);
  const about = [
    kind,
    sizeWords(file.size),
    isOpen && !isUsual && "neither a picture nor a PDF",
    !isOpen && shortDate(day),
    !isOpen && !one.fault && description.trim(),
    state.is === "here" && !isOpen && !one.fault && !isIn && "not chosen",
  ];
  return (
    <li>
      <span className={styles.name}>
        {isOpen ? <CheckField label={file.name} checked={isIn} onChange={onTick} /> : file.name}
      </span>
      {status && <Status kind={status[1]}>{status[0]}</Status>}
      <p className={styles.small}>{about.filter(Boolean).join(" · ")}</p>
      {why && <p className={styles.why}>{why}</p>}
      {isOpen && isIn && (
        <fieldset className={styles.fields} aria-label={file.name}>
          <DateField label="Date" value={day} required onChange={(day, fault) => onDay(day, fault)} />
          <TextField label="Description" value={description} maxLength={LONGEST} onChange={onDescription} />
        </fieldset>
      )}
      {isToRetry(state) && (
        <span className={styles.acts}>
          <Button aria={{ "aria-label": `Try again: ${file.name}` }} onPress={onAgain}>
            Try again
          </Button>
        </span>
      )}
      {state.is === "there" && (
        <span className={styles.acts}>
          <Link to={`/images/${state.docNum}`} aria-label={`Open the image: ${file.name}`}>
            Open the image
          </Link>
          <Button
            kind="subtle"
            busy={state.isTaking ?? false}
            aria={{ "aria-label": `Take back: ${file.name}` }}
            onPress={onTakeBack}
          >
            Take back
          </Button>
        </span>
      )}
    </li>
  );
}
