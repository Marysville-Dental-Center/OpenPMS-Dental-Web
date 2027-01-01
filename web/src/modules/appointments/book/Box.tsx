// SPDX-License-Identifier: AGPL-3.0-or-later
// One appointment in the book. It is drawn anew only when something on it has changed.
import { type CSSProperties, memo } from "react";
import { fromArgb, textOn } from "../../../ui/colors";
import { timeText } from "../../../ui/dates";
import { type Appointment, type BookLists, lengthOf, minutesOf, type Patient } from "./answers";
import styles from "./Book.module.css";
import { coloredProcedures, insuranceOf, nameIn, textOf } from "./facts";
import { type BookColors, groundOf, timeBar } from "./look";
import type { Fact, View } from "./view";

export interface BoxProps {
  appointment: Appointment;
  patient: Patient | undefined;
  lists: BookLists;
  view: View;
  colors: BookColors;
  /** Minutes in one step of the book. */
  step: number;
  at: number;
  of: number;
  isLate: boolean;
  isSelected: boolean;
  /** One of them is reached with Tab, the others with the arrow keys. */
  isTabStop: boolean;
  /** An outline of it is being moved. */
  isHeld: boolean;
}

/** These stand on their color, the other letters in it. */
const onColor = new Set(["MedOrPremed_plus", "HasIns_I", "InsToSend_excl", "RecallPastDue_R", "ProphyPerioPastDue_P"]);

const black = (color: number) => fromArgb(color) ?? "#000000";

function statusOf({ Confirmed }: Appointment, { Defs }: BookLists) {
  return Defs.find((one) => one.DefNum === Confirmed && one.Category === "ApptConfirmed");
}

const words: Partial<Record<Appointment["AptStatus"], string>> = {
  Complete: "complete",
  Broken: "broken",
  PtNote: "patient note",
  PtNoteCompleted: "completed patient note",
};

/** What stands in the box, for those who hear the page. */
export function sentence({ appointment, patient, lists }: Pick<BoxProps, "appointment" | "patient" | "lists">): string {
  const start = minutesOf(appointment.AptDateTime);
  return [
    `${timeText(start)} to ${timeText(start + lengthOf(appointment))}`,
    nameIn(patient) || "Patient is gone",
    words[appointment.AptStatus],
    statusOf(appointment, lists)?.ItemName,
    appointment.ProcDescript,
  ]
    .filter(Boolean)
    .join("; ");
}

export const Box = memo(function Box(props: BoxProps) {
  const { appointment, patient, lists, view, colors, step, at, of, isSelected, isTabStop, isHeld } = props;
  const length = lengthOf(appointment);
  const about = { appointment, patient, lists, isLate: props.isLate };
  const ground = groundOf(appointment, { colors, lists, view, late: props.isLate });
  const at_ = (corner: Fact["at"]) => view.facts.filter((one) => one.at === corner);
  const marks = (corner: "UR" | "LR") => {
    const all = at_(corner).map((fact) => <Mark key={fact.key} fact={fact} {...about} />);
    return (
      <span className={`${styles.corner} ${styles[corner]} ${view.isInRow[corner] ? styles.inRow : ""}`}>{all}</span>
    );
  };
  return (
    <button
      type="button"
      data-appointment={appointment.AptNum}
      className={`${styles.box} ${isSelected ? styles.selected : ""} ${isHeld ? styles.pale : ""}`}
      aria-label={sentence(props)}
      aria-pressed={isSelected}
      tabIndex={isTabStop ? 0 : -1}
      style={
        {
          "--from": minutesOf(appointment.AptDateTime),
          "--length": length,
          "--at": at / of,
          "--of": 1 / of,
          "--ground": ground,
        } as CSSProperties
      }
    >
      <span className={styles.timeBar}>
        {timeBar(appointment, lists, step).map((one) => (
          <span
            key={`${one.from} ${one.isHalf}`}
            className={`${styles.stretch} ${one.isHalf ? styles.half : ""}`}
            style={{ "--from": one.from, "--length": one.to - one.from, "--ground": one.color } as CSSProperties}
          />
        ))}
        {[...appointment.ProvBarText].slice(0, Math.floor(length / step)).map((letter, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: each letter belongs to its step of time
          <span key={index} className={styles.letter} style={{ "--from": index * step } as CSSProperties}>
            {letter}
          </span>
        ))}
      </span>
      <span className={styles.words}>
        {at_("Main").map((fact) => (
          <Line key={fact.key} fact={fact} {...about} />
        ))}
        {marks("UR")}
        {marks("LR")}
        {appointment.AptStatus === "Broken" && <Cross />}
      </span>
      <span className={styles.edge} data-edge />
    </button>
  );
});

type Shown = Pick<BoxProps, "appointment" | "patient" | "lists" | "isLate"> & { fact: Fact };

function Line({ fact, ...about }: Shown) {
  const color = black(fact.color);
  if (fact.name === "ConfirmedColor") return <Circle {...about} />;
  if (fact.name === "ProcsColored") {
    const all = coloredProcedures(about.appointment);
    if (all.length === 0) return null;
    return (
      <span className={styles.line}>
        {all.map((one, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same procedure may be there twice, and nothing in it is kept
          <span key={index} style={{ color: one.color === null ? color : black(one.color) }}>
            {one.text}{" "}
          </span>
        ))}
      </span>
    );
  }
  if (fact.name === "InsuranceColor")
    return insuranceOf(about).map((one) => {
      const own = fromArgb(one.color);
      // Black is what a carrier without a color of its own has.
      const ground = own && own !== "#000000" ? own : undefined;
      return (
        <span key={one.text} className={styles.line} style={{ color }}>
          <span style={ground ? { background: ground } : {}}>{one.text}</span>
        </span>
      );
    });
  const text = textOf(fact, about);
  return text ? (
    <span className={styles.line} style={{ color }}>
      {text}
    </span>
  ) : null;
}

function Mark({ fact, ...about }: Shown) {
  if (fact.name === "ConfirmedColor") return <Circle {...about} />;
  const text =
    fact.name === "InsuranceColor"
      ? insuranceOf(about)
          .map((one) => one.text)
          .join("\n")
      : textOf(fact, about);
  if (!text) return null;
  const color = black(fact.color);
  return (
    <span
      className={styles.mark}
      style={onColor.has(fact.name) ? { background: color, color: textOn(color) } : { color }}
    >
      {text}
    </span>
  );
}

function Circle({ appointment, lists }: Pick<Shown, "appointment" | "lists">) {
  const color = fromArgb(statusOf(appointment, lists)?.ItemColor ?? 0) ?? "#ffffff";
  return <span className={styles.circle} style={{ background: color }} />;
}

const Cross = () => (
  <svg className={styles.cross} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 0L100 100M0 100L100 0" />
  </svg>
);
