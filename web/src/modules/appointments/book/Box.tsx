// SPDX-License-Identifier: AGPL-3.0-or-later
// One appointment in the book. It is drawn anew only when something on it has changed. All have the same light blue; the provider's color is
// the strip at the left, the status a word with its dot, and what else the practice's view shows stands below in its order.

import { type CSSProperties, memo } from "react";
import type { MaySeeAlerts } from "../../../app/alertsShown";
import { fromArgb, readableInk, textOn, token } from "../../../ui/colors";
import { timeText } from "../../../ui/dates";
import { Status } from "../../../ui/Mark";
import { onItsWay } from "../payer/words";
import { type Appointment, type BookLists, isNote, lengthOf, minutesOf, type Patient } from "./answers";
import styles from "./Book.module.css";
import { alertOf, coloredProcedures, insuranceOf, nameIn, textOf, wordsOf } from "./facts";
import { type BookColors, colorOf, stripOf, timeBar } from "./look";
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
  /** In the week: the name, what is done, and the dot of the status. */
  isSmall: boolean;
  /** The alerts by name; for others the mark alone. */
  maySeeAlerts: MaySeeAlerts;
  /** The practice has no card on resting: then the mark says its words by itself. */
  hasCard: boolean;
}

/** These name the patient: the first of them is the title. */
const names = new Set(["PatientName", "PatientNameF", "PatientNamePref", "ChartNumAndName", "PatNumAndName"]);
const procedures = new Set(["Procs", "ProcsColored"]);
/** Nothing of these is ever cut: what doesn't fit as a whole is not there. The mark before the name is there in any case. */
const medical = new Set(["MedUrgNote", "PremedFlag"]);
/** These stand on their color, the other letters in it. */
const onColor = new Set(["MedOrPremed_plus", "HasIns_I", "InsToSend_excl", "RecallPastDue_R", "ProphyPerioPastDue_P"]);

/** The practice's color for letters. Black is what has none, and white can't be read. */
function inkOf(color: number): string | undefined {
  const own = fromArgb(color);
  return own && own !== "#000000" ? readableInk(own, token("--block")) : undefined;
}

export const statusOf = ({ Confirmed }: Pick<Appointment, "Confirmed">, { Defs }: Pick<BookLists, "Defs">) =>
  Defs.find((one) => one.DefNum === Confirmed && one.Category === "ApptConfirmed");

const words: Partial<Record<Appointment["AptStatus"], string>> = {
  Complete: "complete",
  Broken: "broken",
  PtNote: "patient note",
  PtNoteCompleted: "completed patient note",
};

/** "G. Test", where there is no room for more. */
const initialAndLast = ({ FName, Preferred, LName }: Patient): string =>
  [(Preferred || FName).slice(0, 1), LName].filter(Boolean).join(". ");

/** What stands in the box, for those who hear the page. */
export function sentence({
  appointment,
  patient,
  lists,
  maySeeAlerts,
}: Pick<BoxProps, "appointment" | "patient" | "lists" | "maySeeAlerts">): string {
  const start = minutesOf(appointment.AptDateTime);
  return [
    `${timeText(start)} to ${timeText(start + lengthOf(appointment))}`,
    nameIn(patient) || "Patient is gone",
    words[appointment.AptStatus],
    statusOf(appointment, lists)?.ItemName,
    appointment.ProcDescript,
    appointment.mark?.preAuth,
    appointment.mark?.historyLine,
    ...wordsOf(alertOf(patient, maySeeAlerts)),
  ]
    .filter(Boolean)
    .join("; ");
}

export const Box = memo(function Box(props: BoxProps) {
  const { appointment, patient, lists, view, colors, step, at, of, isSelected, isTabStop, isHeld } = props;
  const length = lengthOf(appointment);
  const start = minutesOf(appointment.AptDateTime);
  const about = { appointment, patient, lists, isLate: props.isLate };
  const { AptStatus } = appointment;
  const { isSmall } = props;
  const isPlain = isNote(appointment);
  const color = colorOf(appointment, { colors, lists, view, late: props.isLate });
  const strip = isPlain ? color : stripOf(appointment, lists);
  const status = isPlain ? undefined : statusOf(appointment, lists);
  // Another color than the provider's says something: late, or a color chosen for this one.
  const isOther = !isPlain && AptStatus !== "Complete" && color !== strip;
  // No room for a line of its own for the status, nor for what the view has in the corners. All of it is in the panel.
  const lines = (length / step) * view.linesPerStep;
  const isShort = lines < 4;
  const main = view.facts.filter((one) => one.at === "Main" && one.name !== "ConfirmedColor");
  const title = main.find((one) => names.has(one.name)) ?? main[0];
  const does = main.find((one) => procedures.has(one.name));
  const rest = main.filter((one) => one !== title && one !== does);
  const alert = isPlain ? null : alertOf(patient, props.maySeeAlerts);
  const marks = (corner: "UR" | "LR") =>
    view.facts
      .filter((one) => one.at === corner && one.name !== "ConfirmedColor")
      .map((fact) => <Mark key={fact.key} fact={fact} {...about} />);
  const state = status && (
    <span className={styles.state}>
      <Status isMark color={fromArgb(status.ItemColor)}>
        {status.ItemName}
      </Status>
    </span>
  );
  return (
    <button
      type="button"
      data-appointment={appointment.AptNum}
      className={[
        styles.box,
        isSelected && styles.selected,
        isHeld && styles.pale,
        AptStatus === "Broken" && styles.broken,
        (AptStatus === "Complete" || AptStatus === "PtNoteCompleted") && styles.gone,
        isShort && !isSmall && styles.short,
        isSmall && styles.small,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label={sentence(props)}
      aria-pressed={isSelected}
      tabIndex={isTabStop ? 0 : -1}
      style={
        {
          "--from": start,
          "--length": length,
          "--at": at / of,
          "--of": 1 / of,
          "--strip": strip,
        } as CSSProperties
      }
    >
      <span className={`${styles.timeBar} ${appointment.ProvBarText ? styles.typed : ""}`}>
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
        {/* Where the name needs the line, the time goes before what is done. */}
        <span className={`${styles.top} ${lines < 2 ? styles.single : ""}`}>
          <strong style={{ color: title && inkOf(title.color) }}>
            {alert?.mark && (
              <b
                className={`${styles.alarm} ${alert.mark === "+" ? styles.onFile : ""}`}
                title={props.hasCard ? undefined : wordsOf(alert).join("\n")}
              >
                {alert.mark}
              </b>
            )}
            {isSmall && patient && title && names.has(title.name)
              ? initialAndLast(patient)
              : title && textOf(title, about)}
          </strong>
          <span className={styles.time}>{timeText(start, { isShort: true })}</span>
          {does && (
            <span className={styles.does}>
              <Procedures fact={does} {...about} />
              {!isShort && !isSmall && marks("UR")}
              {!isShort && !isSmall && appointment.mark?.history && (
                <span className={`${styles.mark} ${styles.history}`}>{appointment.mark.history}</span>
              )}
            </span>
          )}
          {(isShort || isSmall) && state}
        </span>
        {!isShort && !isSmall && (
          <span className={styles.foot}>
            {state}
            <span className={styles.amounts}>{marks("LR")}</span>
          </span>
        )}
        {isOther && !isSmall && (
          <span className={styles.line}>
            <Status color={color}>{props.isLate ? "Late" : "Own color"}</Status>
          </span>
        )}
        {AptStatus === "Broken" && !isSmall && <span className={styles.line}>Broken</span>}
        {!isSmall && rest.map((fact) => <Line key={fact.key} fact={fact} {...about} />)}
      </span>
      <span className={styles.edge} data-edge />
    </button>
  );
});

type Shown = Pick<BoxProps, "appointment" | "patient" | "lists" | "isLate"> & { fact: Fact };

function Procedures({ fact, ...about }: Shown) {
  const ink = inkOf(fact.color);
  if (fact.name === "Procs")
    return (
      <span className={styles.names} style={{ color: ink }}>
        {textOf(fact, about)}
      </span>
    );
  return (
    <span className={styles.names}>
      {coloredProcedures(about.appointment).map((one, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the same procedure may be there twice, and nothing in it is kept
        <span key={index} style={{ color: one.color === null ? ink : inkOf(one.color) }}>
          {one.text}{" "}
        </span>
      ))}
    </span>
  );
}

function Line({ fact, ...about }: Shown) {
  if (procedures.has(fact.name)) return <Procedures fact={fact} {...about} />;
  if (fact.name === "InsuranceColor")
    return insuranceOf(about).map(({ text, color }) => {
      const own = fromArgb(color);
      return (
        <span key={text} className={styles.line}>
          {/* Black is what a carrier without a color of its own has. */}
          {own && own !== "#000000" ? <Status color={own}>{text}</Status> : text}
        </span>
      );
    });
  const text = textOf(fact, about);
  if (fact.name === "PreAuthFlag")
    return text ? (
      <span className={styles.line}>
        <PreAuth fact={fact} {...about} />
      </span>
    ) : null;
  const ink = inkOf(fact.color);
  if (text && medical.has(fact.name))
    return (
      <span className={styles.whole} style={{ color: ink }}>
        <span>{text}</span>
      </span>
    );
  return text ? (
    <span className={`${styles.line} ${ink ? styles.strong : ""}`} style={{ color: ink }}>
      {text}
    </span>
  ) : null;
}

/** On the color of the carrier that wants it, where that has one. */
function PreAuth({ fact, appointment: { mark } }: Shown) {
  if (!mark) return null;
  const ground = mark.color ? fromArgb(mark.color) : undefined;
  const isComing = mark.preAuth === onItsWay;
  const style = ground
    ? { background: ground, color: textOn(ground) }
    : isComing
      ? undefined
      : { color: inkOf(fact.color) };
  return (
    <span className={`${styles.mark} ${isComing ? styles.coming : ""}`} style={style}>
      {mark.preAuth}
    </span>
  );
}

/** One letter or a few, in a corner. */
function Mark({ fact, ...about }: Shown) {
  const text =
    fact.name === "InsuranceColor"
      ? insuranceOf(about)
          .map((one) => one.text)
          .join("\n")
      : textOf(fact, about);
  if (!text) return null;
  if (fact.name === "PreAuthFlag") return <PreAuth fact={fact} {...about} />;
  const own = fromArgb(fact.color) ?? "#000000";
  return (
    <span
      className={styles.mark}
      style={onColor.has(fact.name) ? { background: own, color: textOn(own) } : { color: inkOf(fact.color) }}
    >
      {text}
    </span>
  );
}
