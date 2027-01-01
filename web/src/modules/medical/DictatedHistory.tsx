// SPDX-License-Identifier: AGPL-3.0-or-later
// What was dictated of a patient's medical history, read beside what the chart has (FormMedical.Dictated in the Windows app). Nothing goes into the
// chart without a person's tick at that line, and then by the same saves as with Add. It only adds: no line ever changes or ends an entry, and
// what speaks against the chart is said and left to a person.
import { useMemo, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useDecisions } from "../../app/decisions";
import { markWords, questionsOf } from "../../app/dictation/draft";
import { type Job, plain } from "../../app/dictation/jobs";
import { Missing, Said } from "../../app/dictation/Marked";
import { useDictationSettings } from "../../app/dictation/settings";
import { useDraft, useJobEnds } from "../../app/dictation/use";
import { useNumbering } from "../../app/dictation/Words";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { type Permission, useRights } from "../../app/rights";
import { isInDoubt } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import { CheckField, NoteField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { Panel, Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Loading } from "../../ui/States";
import {
  type ByKind,
  contradicted,
  type InChart,
  inChart,
  type Kind,
  kinds,
  type Line,
  type Listed,
  likeOnes,
  linesOf,
} from "./dictated";
import { Beside, type Ready } from "./Entry";
import { allergyFields, medicationFields } from "./fields";
import { refusalWords } from "./form";
import { allergyName, isOther, isTaken, medicationName } from "./history";
import styles from "./Medical.module.css";
import { type AnySaved, useAllergies, useMedications, useProblems } from "./saves";

const title = "Dictated Medical History";

const words: Readonly<Record<Kind, { heading: string; one: string; note: string; right: Permission; none: string }>> = {
  Allergy: {
    heading: "Allergies",
    one: "allergy",
    note: "Reaction Description",
    right: "PatAllergyListEdit",
    none: "The chart has no allergies.",
  },
  Medication: {
    heading: "Medications",
    one: "medication",
    note: "Notes for this Patient",
    right: "PatMedicationListEdit",
    none: "The chart has no medications.",
  },
  Condition: {
    heading: "Problems",
    one: "problem",
    note: "Note",
    right: "PatProblemListEdit",
    none: "The chart has no problems.",
  },
};
/** So long a reaction may be. Nothing is cut off: a longer one is shortened by a person. */
const longestReaction = 255;

/** For `useDictation`: the panel in which a dictated history is read. */
export const reviewOf = (PatNum: number) => (job: Job, onClose: () => void) => (
  <Beside PatNum={PatNum} title={title}>
    {(medical) => <Dictated key={job.JobNum} job={job} medical={medical} onClose={onClose} />}
  </Beside>
);

/** What a person has done with a line. */
interface Done {
  /** Another entry of the list than the one whose name was said. */
  number?: number | null;
  /** The text that goes along. By itself all that was heard. */
  note?: string;
  isTicked?: boolean;
  isAdded?: boolean;
  /** The answer was lost: until it is known, nothing of the line can be changed. */
  isInDoubt?: boolean;
}

/** What a patient typed as "Other" stands in its text, so that is read with it, and is the name that one says. */
const typed = (name: string, text: string | undefined) =>
  isOther(name) && text ? { name: `${name} (${text})`, called: text } : { name };

/** What the chart has now, by the names that the lists of the page show. */
function useChart({ history, names, lists }: Ready): ByKind<InChart> {
  const today = useToday();
  return useMemo(() => {
    const brands = new Map(lists.Medications.map((one) => [one.MedicationNum, one.MedName]));
    const brandOf = (MedicationNum: number | null | undefined) => brands.get(MedicationNum ?? 0);
    return {
      Allergy: history.Allergies.map((one) => ({
        number: one.AllergyDefNum ?? null,
        ...typed(allergyName(one), one.Reaction),
        isActive: one.StatusIsActive ?? false,
      })),
      Medication: history.Medications.map((one) => ({
        number: one.MedicationNum || null,
        name: medicationName(one, names),
        called: brandOf(one.MedicationNum) ?? medicationName(one, names),
        isActive: isTaken(one, today),
      })),
      Condition: history.Problems.map((one) => ({
        number: one.DiseaseDefNum ?? null,
        ...typed(names.problem(one.DiseaseDefNum) || "MISSING PROBLEM", one.PatNote),
        isActive: one.ProbStatus === "Active",
      })),
    };
  }, [history, names, lists, today]);
}

function useListed({ lists }: Ready) {
  const read = useApi("listAllergyDefs", { Query: { Limit: 1000 } }, { old: { types: ["allergydef.*"] } });
  const allergies = read.data?.data.Items;
  const listed = useMemo(
    (): ByKind<Listed> | null =>
      allergies
        ? {
            Allergy: allergies.map(({ AllergyDefNum = 0, Description = "", IsHidden = false }) => ({
              value: AllergyDefNum,
              text: Description,
              isHidden: IsHidden,
            })),
            Medication: lists.Medications.map((one) => ({
              value: one.MedicationNum,
              text: one.MedName,
              isHidden: one.IsHidden,
            })),
            Condition: lists.DiseaseDefs.map((one) => ({
              value: one.DiseaseDefNum,
              text: one.DiseaseName,
              isHidden: one.IsHidden,
            })),
          }
        : null,
    [allergies, lists],
  );
  return { listed, error: read.error, retry: () => void read.refetch() };
}

function Dictated({ job, medical, onClose }: { job: Job; medical: Ready; onClose: () => void }) {
  const { PatNum, lists, readAgain } = medical;
  const { settings } = useDictationSettings();
  const isWanted = settings?.hasDrafts ?? false;
  const drafting = useDraft(job, "MedHistory", { ToothNumbering: useNumbering() }, isWanted);
  const { draft } = drafting;
  const { listed, error: unread, retry } = useListed(medical);
  const chart = useChart(medical);
  const transcript = plain(job.Transcript);
  const heard = draft?.Content as Schemas["SpeechDraftMedHistory"] | undefined;
  const lines = useMemo(() => (heard && listed ? linesOf(heard, listed) : null), [heard, listed]);

  const [all, setAll] = useState<Readonly<Record<string, Done>>>({});
  const [chosen, setChosen] = useState<Line | null>(null);
  const [trouble, setTrouble] = useState("");
  const [isAdding, setAdding] = useState(false);
  const change = (key: string, more: Done) => setAll((before) => ({ ...before, [key]: { ...before[key], ...more } }));

  const rights = useRights();
  const mayGoOn = useDecisions(PatNum);
  const allergies = useAllergies(medical);
  const medications = useMedications(medical);
  const problems = useProblems(medical);
  const ends = useJobEnds();
  const ask = useAsk();
  const tell = useTell();
  /** As the chart is when a save is over, and not as it was when one pressed Add. */
  const last = useRef(chart);
  last.current = chart;

  const views = (lines ?? []).map((line) => {
    const done = all[line.key] ?? {};
    const value = done.number === undefined ? line.number : done.number;
    const entry = listed?.[line.kind].find((one) => one.value === value);
    const note = done.note ?? line.text;
    const has = entry && inChart(entry, chart[line.kind]);
    const isTooLong = line.kind === "Allergy" && note.length > longestReaction;
    const why =
      line.said === "isNot"
        ? "Said with a no, or as something that was, so it isn't entered from here. If it is meant otherwise, enter it with Add at the list."
        : line.said === "ofAnother"
          ? "Said of somebody else, so it isn't entered from here. If it is the patient's own, enter it with Add at the list."
          : done.isAdded
            ? "Added to the chart."
            : has
              ? `The chart has it already: ${has.name}${has.isActive ? "" : ", not active any more. Whether it is active again is changed in the chart"}.`
              : (blockedText(rights.missing(words[line.kind].right)) ??
                (!entry
                  ? "Choose it from the practice's list first."
                  : isTooLong
                    ? `A reaction can have ${longestReaction} characters. Shorten it; nothing is cut off by itself.`
                    : undefined));
    const isOpen = line.said === "is" && !done.isAdded && !has;
    return { line, done, entry, note, why, isOpen, isTicked: Boolean(done.isTicked) && why === undefined };
  });
  const ticked = views.filter((one) => one.isTicked);
  const doubtful = views.filter((one) => one.done.isInDoubt && one.why === undefined);
  const added = Object.values(all).filter((one) => one.isAdded).length;
  const left = views.filter((one) => one.isOpen).length;

  const send = ({ line, entry, note }: (typeof views)[number]): Promise<AnySaved> => {
    const number = entry?.value ?? 0;
    if (line.kind === "Allergy")
      return allergies.add({ PatNum, ...allergyFields(), AllergyDefNum: number, Reaction: note.trim() });
    if (line.kind === "Condition") return problems.add({ PatNum, DiseaseDefNum: number, PatNote: note.trim() });
    const RxCui = lists.Medications.find((one) => one.MedicationNum === number)?.RxCui ?? 0;
    return medications.add({ PatNum, ...medicationFields(), MedicationNum: number, RxCui, PatNote: note.trim() });
  };
  const rulesFor = ({ line, entry }: (typeof views)[number]) => {
    const number = entry?.value ?? 0;
    if (line.kind === "Allergy") return { Kind: "Allergy", AllergyDefNum: number, IsNew: true } as const;
    if (line.kind === "Condition") return { Kind: "Problem", DiseaseDefNum: number, IsNew: true } as const;
    return { Kind: "Medication", MedicationNum: number, IsNew: true } as const;
  };

  /** One after the other, each by the save that Add has too. The first that isn't saved ends it, and the rest stays ticked. */
  const add = async () => {
    setTrouble("");
    setAdding(true);
    const now = new Set<string>();
    try {
      for (const one of ticked) {
        const { line, entry } = one;
        if (!entry) continue;
        // Said twice, or entered by a colleague meanwhile: the chart has it, and it isn't added a second time.
        const id = `${line.kind} ${entry.value}`;
        if (now.has(id) || inChart(entry, last.current[line.kind])) {
          change(line.key, { isTicked: false });
          continue;
        }
        if (!(await mayGoOn([rulesFor(one)], `Add ${entry.text}`))) {
          change(line.key, { isTicked: false });
          continue;
        }
        const saved = await send(one);
        if (!saved.ok) {
          const isLost = isInDoubt(saved.error);
          change(line.key, { isInDoubt: isLost });
          setTrouble(`${entry.text}: ${refusalWords(saved.error)}`);
          // What there is now: if it is in the chart after all, the line says so.
          if (isLost) void readAgain();
          return;
        }
        now.add(id);
        change(line.key, { isAdded: true, isTicked: false, isInDoubt: false });
      }
    } finally {
      setAdding(false);
    }
  };

  /** Its words have served: they and the recording are deleted. */
  const finish = async () => {
    const isSure =
      (left === 0 && added > 0) ||
      (await ask({
        title: "Done with this dictation?",
        text: [
          left > 0 && (left === 1 ? "1 line was not added." : `${left} lines were not added.`),
          "Its text and its recording are deleted. What was added to the chart stays.",
        ]
          .filter(Boolean)
          .join(" "),
        yes: "Done",
        no: "Look again",
        isCareful: true,
      }));
    if (!isSure) return;
    const done = await (added > 0 ? ends.accept(job.JobNum, "MedHistory") : ends.discard(job.JobNum));
    if (done.ok) return onClose();
    tell({ kind: "danger", text: troubleOf(done.error).title });
  };

  return (
    <Panel
      title={title}
      about="Read each line beside the chart. Only what you tick is added."
      isWide
      onClose={onClose}
      isUnsaved={ticked.length > 0 || views.some(({ done }) => done.note !== undefined && !done.isAdded)}
      isSaving={isAdding}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      buttons={
        <>
          <Button
            kind="primary"
            busy={isAdding}
            why={ticked.length === 0 ? "Tick what is right first." : undefined}
            onPress={() => void add()}
          >
            {ticked.length > 1 ? `Add ${ticked.length} to the Chart` : "Add to the Chart"}
          </Button>
          <Button
            busy={ends.isBusy || isAdding}
            why={doubtful.length > 0 ? "Nobody knows yet whether a line was added. Press Add once more." : undefined}
            onPress={() => void finish()}
          >
            Done
          </Button>
        </>
      }
    >
      {settings && !isWanted && (
        <Bar kind="info">
          Drafts are turned off for the practice, so no lines are made from this dictation. Below is what was said:
          enter it with Add at each list. The dictation waits for you in Dictations.
        </Bar>
      )}
      {drafting.isMaking && <Loading>Writing the lines. This can take a minute or two.</Loading>}
      {drafting.problem && (
        <Bar kind="danger" actions={drafting.problem.canTryAgain && <Button onPress={drafting.make}>Try Again</Button>}>
          {drafting.problem.text}
        </Bar>
      )}
      {unread ? (
        <Bar kind="warning" actions={<Button onPress={retry}>Retry</Button>}>
          {`The list of allergies can't be read. ${refusalWords(unread)}`}
        </Bar>
      ) : null}
      {lines?.length === 0 && <Bar kind="info">Nothing about allergies, medications or problems was found in it.</Bar>}
      {lines &&
        listed &&
        kinds.map((kind) => {
          const own = views.filter((one) => one.line.kind === kind);
          // The chart's own list stands there as soon as something was said of any kind, so that one reads both.
          return (
            lines.length > 0 && (
              <Section key={kind} title={`${words[kind].heading}, dictated`}>
                <Has kind={kind} chart={chart[kind]} />
                {own.length > 0 && (
                  <ul className={styles.dictated} aria-label={`${words[kind].heading}, dictated`}>
                    {own.map((one) => (
                      <LineRow
                        key={one.line.key}
                        {...one}
                        transcript={transcript}
                        listed={listed}
                        chart={chart}
                        isLocked={isAdding || one.done.isInDoubt === true}
                        isChosen={chosen === one.line}
                        onChoose={() => setChosen(one.line)}
                        onChange={(more) => change(one.line.key, more)}
                      />
                    ))}
                  </ul>
                )}
              </Section>
            )
          );
        })}
      {draft && questionsOf(draft).length > 0 && (
        <Section title="To Check">
          <ul className={styles.chosen}>
            {questionsOf(draft).map((one) => (
              <li key={one}>{one}</li>
            ))}
          </ul>
        </Section>
      )}
      <Missing JobNum={job.JobNum} />
      <Said transcript={transcript} quotes={chosen?.quotes ?? []} isVisit={false} />
    </Panel>
  );
}

/** What the chart has of this kind, each name whole. */
function Has({ kind, chart }: { kind: Kind; chart: readonly InChart[] }) {
  const named = (isActive: boolean) =>
    chart
      .filter((one) => one.isActive === isActive)
      .map((one) => one.name)
      .join(", ");
  const [active, others] = [named(true), named(false)];
  return (
    <p className={styles.quiet}>
      {active ? (
        <>
          In the chart: <strong>{active}</strong>
        </>
      ) : (
        words[kind].none
      )}
      {others && `. Not active any more: ${others}`}
    </p>
  );
}

function LineRow({
  line,
  done,
  entry,
  note,
  why,
  isOpen,
  isTicked,
  transcript,
  listed,
  chart,
  isLocked,
  isChosen,
  onChoose,
  onChange,
}: {
  line: Line;
  done: Done;
  entry: Listed | undefined;
  note: string;
  why: string | undefined;
  /** It could be entered: it is the patient's own, and the chart doesn't have it. */
  isOpen: boolean;
  isTicked: boolean;
  transcript: string;
  listed: ByKind<Listed>;
  chart: ByKind<InChart>;
  isLocked: boolean;
  isChosen: boolean;
  onChoose: () => void;
  onChange: (more: Done) => void;
}) {
  const own = words[line.kind];
  const against = contradicted(line, chart);
  const isEntry = line.said === "is" && !done.isAdded;
  const like = isEntry ? likeOnes(line, entry, chart, listed) : { inChart: [], inList: [] };
  const quoted = line.quotes.map(({ at, length }) => transcript.slice(at, at + length)).filter(Boolean);
  const isUncertain =
    line.isUnclear ||
    line.mark !== null ||
    line.question !== "" ||
    !entry ||
    like.inChart.length + like.inList.length > 0;
  return (
    <li>
      <div className={styles.forAllLine}>
        {line.said === "is" && (
          <CheckField
            label={`Add ${entry?.text ?? line.text}`}
            labelHidden
            checked={isTicked}
            readOnly={isLocked || why !== undefined}
            onChange={(is) => onChange({ isTicked: is })}
          />
        )}
        <strong className={styles.heard}>{line.text}</strong>
        {done.isAdded && <Mark kind="good">Added</Mark>}
        {done.isInDoubt && !done.isAdded && <Mark kind="attention">Maybe added</Mark>}
        {isOpen && isUncertain && <Mark kind="attention">Uncertain</Mark>}
      </div>
      <p className={styles.heard}>
        {quoted.length > 0 ? (
          <>
            {"Heard: "}
            <q>{quoted.join(" … ")}</q>{" "}
            <Button kind="link" pressed={isChosen} onPress={onChoose}>
              Show it in the text
            </Button>
          </>
        ) : (
          markWords.notFound
        )}
      </p>
      {line.mark && quoted.length > 0 && <p className={styles.quiet}>{markWords[line.mark]}</p>}
      {line.isUnclear && isOpen && (
        <Bar kind="warning">
          Please read: there is a no in it, something that was, or somebody else, and it isn't clear of what it is said.
          Tick it if the patient has this allergy.
        </Bar>
      )}
      {line.question && <p>{line.question}</p>}
      {against.length > 0 && (
        <Bar kind="warning">
          {`The chart has ${against.length === 1 ? "this as active" : `these ${against.length} as active`}: ${against.map(({ name }) => name).join(", ")}. Nothing was changed. Ask once more, and change it in the chart if it is so.`}
        </Bar>
      )}
      {like.inChart.length > 0 && (
        <Bar kind="warning">
          {`The chart has ${like.inChart.join(", ")}. ${entry ? entry.text : "What was said"} sounds or reads like it and isn't taken for the same: look which one is meant.`}
        </Bar>
      )}
      {like.inList.length > 0 && (
        <p className={styles.quiet}>{`The practice's list also has: ${like.inList.join(", ")}.`}</p>
      )}
      {isEntry && (
        <>
          <PickField
            label={`The ${own.one} in the practice's list`}
            isWide
            value={entry?.value ?? null}
            choices={listed[line.kind]}
            none="Not found by its whole name. Search the list"
            showHidden="Show hidden"
            readOnly={isLocked}
            // The tick was for the other one.
            onChange={(number) => onChange({ number, isTicked: false })}
          />
          <NoteField
            label={own.note}
            hint="As it was heard, whole. Change what isn't right."
            rows={2}
            value={note}
            readOnly={isLocked}
            onChange={(next) => onChange({ note: next, isTicked: false })}
          />
        </>
      )}
      {why && !done.isAdded && <p className={styles.quiet}>{why}</p>}
    </li>
  );
}
