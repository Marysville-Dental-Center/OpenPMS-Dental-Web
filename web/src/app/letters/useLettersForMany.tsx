// SPDX-License-Identifier: AGPL-3.0-or-later
// Letters to many: one layout for all who were marked, one printing, and then the question whether to keep them. It says before for whom something
// couldn't be filled. What is kept is what was printed: nothing is filled a second time.
import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { useLists } from "../lists";
import { useSidePanel, useUnsaved } from "../panel";
import { troubleOf } from "../problems";
import { useSave } from "../saving";
import { NotPrinted, usePrintSheets } from "../sheets/usePrintSheets";
import { type Layout, layoutLists, letterLayouts } from "./layouts";
import styles from "./Many.module.css";
import { atOnce, emptyIn, inParts, type Letter, type LetterFor, type Sheet, storedOf, whyNotPrinted } from "./many";
import { measured } from "./measure";

export type { LetterFor } from "./many";

export interface LettersForMany {
  /** In the order in which the letters are printed, each patient once. */
  people: readonly LetterFor[];
  /** The type of the layouts to choose from. */
  kind: "PatientLetter";
  /** Once, when the panel closes. `savedFor`: whose letter is kept. */
  onDone?: ((result: { isPrinted: boolean; savedFor: readonly number[] }) => void) | undefined;
}

/** `const writeLetters = useLettersForMany()`, then `writeLetters({ people, kind: "PatientLetter" })`. With nobody it opens nothing. */
export function useLettersForMany(): (letters: LettersForMany) => void {
  const { open, close } = useSidePanel();
  return useCallback(
    (letters) => {
      if (letters.people.length === 0) return;
      void open(<ManyPanel {...letters} onClose={close} />, { name: "letters for many", keepsPage: true });
    },
    [open, close],
  );
}

type Fill = Operations["fillSheets"]["Body"];
const wordsFor = (error: unknown): string => {
  if (error instanceof NotPrinted) return error.message;
  const { title, text } = troubleOf(error);
  return [title, text]
    .map((one) => one.replace(/\.$/, ""))
    .filter(Boolean)
    .join(". ")
    .concat(".");
};
const count = (number: number, one: string) => `${number.toLocaleString("en-US")} ${one}${number === 1 ? "" : "s"}`;

function ManyPanel({ people, kind, onDone, onClose }: LettersForMany & { onClose: () => void }) {
  const today = useToday();
  const { lists, error, refetch } = useLists(...layoutLists);
  const [key, setKey] = useState<string | null>(null);
  const [letters, setLetters] = useState<ReadonlyMap<number, Letter>>(new Map());
  const [step, setStep] = useState<"choosing" | "filling" | "filled" | "printing" | "asking" | "saving" | "kept">(
    "choosing",
  );
  const [saved, setSaved] = useState<ReadonlyMap<number, null | { error: unknown }>>(new Map());
  const [trouble, setTrouble] = useState("");
  const { put, paper } = usePrintSheets();
  const { save: note } = useSave("logPrinting");
  const { save: keep } = useSave("createSheets");
  /** One more each time that it is begun anew; what comes for an earlier one is left aside. */
  const round = useRef(0);
  // What is printed and not kept yet is asked about before one goes.
  useUnsaved(step === "asking" || step === "saving");

  const result = useRef({ isPrinted: false, savedFor: [] as readonly number[] });
  result.current.savedFor = people.flatMap(({ PatNum }) => (saved.get(PatNum) === null ? [PatNum] : []));
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(
    () => () => {
      round.current += 1;
      done.current?.({ ...result.current });
    },
    [],
  );

  const layouts = lists ? letterLayouts(kind, lists) : [];
  const layout = layouts.find((one) => one.key === key) ?? layouts[0];

  const fill = async (of: Layout, whom: readonly LetterFor[]) => {
    const own = ++round.current;
    setStep("filling");
    setTrouble("");
    if (whom === people) setLetters(new Map());
    for (const part of inParts(whom, atOnce)) {
      const filled = new Map<number, Letter>();
      try {
        const { data } = await ask("fillSheets", {
          Body: { ...of.of, PatNums: part.map(({ PatNum }) => PatNum) } as Fill,
        });
        for (const { RecordNum, ...sheet } of data.Sheets) filled.set(RecordNum, { sheet });
        for (const { PatNum } of part) if (!filled.has(PatNum)) filled.set(PatNum, { isGone: true });
      } catch (fault) {
        for (const { PatNum } of part) filled.set(PatNum, { error: fault });
      }
      if (round.current !== own) return;
      setLetters((before) => new Map([...before, ...filled]));
    }
    if (round.current === own) setStep("filled");
  };

  const sheetOf = (PatNum: number): Sheet | undefined => {
    const letter = letters.get(PatNum);
    return letter && "sheet" in letter ? letter.sheet : undefined;
  };
  const why = (PatNum: number): string | undefined => {
    const letter = letters.get(PatNum);
    if (!letter) return undefined;
    if ("sheet" in letter) return whyNotPrinted(letter.sheet, measured);
    return "error" in letter ? wordsFor(letter.error) : "This patient is no longer there.";
  };
  const isFilled = step !== "choosing" && step !== "filling";
  const failed = isFilled ? people.filter(({ PatNum }) => why(PatNum)) : [];
  const ready = isFilled ? people.filter(({ PatNum }) => !why(PatNum)) : [];
  const incomplete = ready.flatMap((one) => {
    const sheet = sheetOf(one.PatNum);
    const empty = sheet ? emptyIn(sheet) : [];
    return empty.length > 0 ? [{ ...one, empty }] : [];
  });

  const print = async () => {
    if (!layout) return;
    setStep("printing");
    setTrouble("");
    try {
      const which = "SheetDefNum" in layout.of ? layout.of : { Name: layout.name };
      for (const { PatNum } of ready) {
        const Body = {
          Kind: "Sheet",
          Action: "Printed",
          Date: today,
          ...which,
          PatNum,
        } as Operations["logPrinting"]["Body"];
        const noted = await note({ Body });
        if (!noted.ok) throw noted.error;
      }
      await put(ready.flatMap(({ PatNum }) => sheetOf(PatNum) ?? []));
      result.current.isPrinted = true;
      setStep("asking");
    } catch (fault) {
      setTrouble(`Not printed. ${wordsFor(fault)}`);
      setStep("filled");
    }
  };
  /** One after the other. Each is a save of its own, so that one that fails holds up no other one, and a lost answer makes none twice. */
  const keepAll = async () => {
    const own = ++round.current;
    setStep("saving");
    for (const { PatNum } of ready) {
      if (round.current !== own) return;
      const sheet = sheetOf(PatNum);
      if (!sheet || saved.get(PatNum) === null) continue;
      const answer = await keep({ Body: storedOf(sheet) });
      setSaved((before) => new Map(before).set(PatNum, answer.ok ? null : { error: answer.error }));
    }
    setStep("kept");
  };
  const keptCount = ready.filter(({ PatNum }) => saved.get(PatNum) === null).length;
  const notKept = ready.flatMap((one) => {
    const fault = saved.get(one.PatNum);
    return fault ? [{ ...one, why: wordsFor(fault.error) }] : [];
  });

  return (
    <Panel
      title="Letters"
      about={count(people.length, "patient")}
      isUnsaved={step === "asking" || step === "saving"}
      isSaving={step === "saving"}
      message={
        (trouble || step === "asking" || step === "saving" || (step === "kept" && notKept.length > 0)) && (
          <>
            {trouble && <Bar kind="danger">{trouble}</Bar>}
            {step === "asking" && (
              <Bar
                kind="warning"
                actions={
                  <>
                    <Button kind="primary" onPress={() => void keepAll()}>
                      Yes, save them
                    </Button>
                    <Button onPress={() => setStep("kept")}>No</Button>
                  </>
                }
              >
                Would you like to save the sheets for the selected patients?
              </Bar>
            )}
            {step === "saving" && <Bar kind="info">{`${keptCount} of ${ready.length} are saved.`}</Bar>}
            {step === "kept" && notKept.length > 0 && (
              <Bar kind="danger" actions={<Button onPress={() => void keepAll()}>Save these again</Button>}>
                {`${keptCount} of ${ready.length} are saved. ${count(notKept.length, "letter")} could not be saved.`}
              </Bar>
            )}
          </>
        )
      }
      buttons={
        <>
          {!isFilled && (
            <Button
              kind="primary"
              busy={step === "filling"}
              why={layout ? undefined : "The letters are still being read."}
              onPress={() => layout && void fill(layout, people)}
            >
              Fill the letters
            </Button>
          )}
          {isFilled && (
            <Button
              kind={step === "filled" ? "primary" : "plain"}
              icon="print"
              busy={step === "printing"}
              why={
                ready.length === 0
                  ? "None of the letters can be printed."
                  : step === "saving"
                    ? "They are being saved."
                    : undefined
              }
              onPress={() => void print()}
            >
              {step === "filled" || step === "printing" ? `Print ${count(ready.length, "letter")}` : "Print again"}
            </Button>
          )}
          <Button onPress={onClose}>{step === "kept" ? "Close" : "Cancel"}</Button>
        </>
      }
      onClose={onClose}
    >
      {paper}
      {error && !lists ? (
        <Failed title={wordsFor(error)} onRetry={refetch} />
      ) : !lists ? (
        <Loading>Reading the letters</Loading>
      ) : (
        <div className={styles.part}>
          <ChoiceField
            label="Letter"
            value={layout?.key ?? null}
            choices={layouts.map((one) => ({ value: one.key, text: one.name }))}
            readOnly={step !== "choosing" && step !== "filled"}
            onChange={(next) => {
              setKey(next);
              // Another layout: nothing of the one before stays.
              round.current += 1;
              setLetters(new Map());
              setStep("choosing");
            }}
          />
          {layout && "BuiltIn" in layout.of && (
            <Bar kind="info">
              This is the letter that comes with the program: it has no text of its own but "letter text". The
              practice's own letters are made in the setup of sheets.
            </Bar>
          )}
          {(layout?.asksProcedures || layout?.namesAppointment) && (
            <Bar kind="info">
              This letter asks for procedures or an appointment of one patient. To many it goes without them: their
              places stay empty.
            </Bar>
          )}
          {step === "filling" && <Loading>{`${letters.size} of ${people.length} are filled`}</Loading>}
          {step === "kept" && notKept.length === 0 && keptCount > 0 && <p>{`${count(keptCount, "letter")}: saved.`}</p>}
          <People title="Not saved" all={notKept.map((one) => ({ ...one, said: one.why }))} />
          <People
            title="Not printed"
            all={failed.map((one) => ({ ...one, said: why(one.PatNum) ?? "" }))}
            action={
              step === "filled" &&
              failed.some(({ PatNum }) => !sheetOf(PatNum)) &&
              layout && (
                <Button
                  onPress={() =>
                    void fill(
                      layout,
                      failed.filter(({ PatNum }) => !sheetOf(PatNum)),
                    )
                  }
                >
                  Fill these again
                </Button>
              )
            }
          />
          <People
            title="Something is missing"
            all={incomplete.map((one) => ({
              ...one,
              said: `Left empty, as nothing is known: ${one.empty.join(", ")}`,
            }))}
          />
          <People title="For" all={people.map((one) => ({ ...one, said: one.about ?? "" }))} isAll />
        </div>
      )}
    </Panel>
  );
}

function People({
  title,
  all,
  action,
  isAll = false,
}: {
  title: string;
  all: readonly (LetterFor & { said: string })[];
  action?: React.ReactNode;
  isAll?: boolean;
}) {
  if (all.length === 0) return null;
  return (
    <Section title={isAll ? `${title} ${all.length}` : `${title}: ${all.length}`}>
      <ul className={styles.people}>
        {all.map(({ PatNum, name, said }) => (
          <li key={PatNum}>
            <span>{name}</span>
            {said && <span className={styles.about}>{said}</span>}
          </li>
        ))}
      </ul>
      {action}
    </Section>
  );
}
