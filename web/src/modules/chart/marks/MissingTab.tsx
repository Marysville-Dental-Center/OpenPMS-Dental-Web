// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Missing/Primary: which teeth are there, and which of them are primary.
import { Button } from "../../../ui/Button";
import { type Numbering, showRange, showTooth, type ToothId } from "../teeth";
import styles from "./Marks.module.css";
import {
  allPermanent,
  allPrimary,
  edentulous,
  hidden,
  hiddenTeeth,
  type Mark,
  type Marks,
  missing,
  mixedDentition,
  notMissing,
  permanent,
  primary,
  unhidden,
  unhideAll,
} from "./marks";
import { useToothMarks } from "./useToothMarks";

export interface MarksProps {
  PatNum: number;
  marks: readonly Mark[];
  numbering: Numbering;
  teeth: readonly ToothId[];
  onTeeth: (teeth: readonly ToothId[]) => void;
}

/** "Tooth 12", "Teeth 2-5", or what to do first. */
export const selectedText = (teeth: readonly ToothId[], numbering: Numbering): string =>
  teeth.length === 0
    ? "No tooth selected"
    : `${teeth.length > 1 ? "Teeth" : "Tooth"} ${showRange(teeth.join(","), numbering).replaceAll(",", ", ")}`;

export const selectFirst = "Please select teeth first.";

export function MissingTab({ PatNum, marks, numbering, teeth, onTeeth }: MarksProps) {
  const { mark, isSaving } = useToothMarks(PatNum);
  // The teeth are let go afterwards, as what was selected may not be there any more.
  const run = async (what: Marks) => {
    if (await mark(what)) onTeeth([]);
  };
  const ofSelected = (text: string, what: (teeth: readonly ToothId[]) => Marks) => (
    <Button busy={isSaving} onPress={() => void run(what(teeth))} {...(teeth.length === 0 && { why: selectFirst })}>
      {text}
    </Button>
  );
  const ofAll = (text: string, what: Marks) => (
    <Button busy={isSaving} onPress={() => void run(what)}>
      {text}
    </Button>
  );
  const who = selectedText(teeth, numbering);
  const gone = hiddenTeeth(marks);
  return (
    <div className={styles.tab}>
      <fieldset className={styles.group}>
        <legend>Missing</legend>
        <div className={styles.line}>
          <span className={styles.who}>{who}</span>
          {ofSelected("Missing", missing)}
          {ofSelected("Not Missing", notMissing)}
          {ofSelected("Hidden", hidden)}
        </div>
        <div className={styles.line}>
          <span className={styles.who}>All teeth</span>
          {ofAll("Edentulous", edentulous)}
        </div>
      </fieldset>
      <fieldset className={styles.group}>
        <legend>Primary</legend>
        <div className={styles.line}>
          <span className={styles.who}>{who}</span>
          {ofSelected("Primary", primary)}
          {ofSelected("Permanent", permanent)}
        </div>
        <div className={styles.line}>
          <span className={styles.who}>All teeth</span>
          {ofAll("Set All Primary", allPrimary)}
          {ofAll("Set All Permanent", allPermanent)}
          {ofAll("Set Mixed Dentition", mixedDentition)}
        </div>
      </fieldset>
      <section className={styles.line} aria-label="Hidden Teeth">
        <strong>Hidden Teeth</strong>
        <span className={styles.quiet}>{gone.length > 0 ? "including numbers" : "None."}</span>
        {gone.map((tooth) => (
          <Button key={tooth} iconAfter="close" busy={isSaving} onPress={() => void run(unhidden([tooth]))}>
            {`Unhide ${showTooth(tooth, numbering)}`}
          </Button>
        ))}
        {gone.length > 1 && ofAll("Unhide All", unhideAll)}
      </section>
    </div>
  );
}
