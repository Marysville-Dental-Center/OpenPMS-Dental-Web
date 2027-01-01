// SPDX-License-Identifier: AGPL-3.0-or-later
// A box for a signature on an eForm: drawn by hand, and by who is there. An eForm knows no signature by a button, and nobody signs for somebody else.
import { useInPractice } from "../../../app/clock";
import { Button } from "../../../ui/Button";
import { shortDate, timeText } from "../../../ui/dates";
import { SignatureBox, type Stroke } from "../../../ui/SignatureBox";
import type { BoxState, Drawn } from "./draft";
import styles from "./EForm.module.css";
import { type Field, nameOf } from "./rules";

// A dot is a line to itself.
const lineOf = (stroke: Stroke): string =>
  `M${(stroke.length > 1 ? stroke : [...stroke, ...stroke]).map((point) => point.join(" ")).join("L")}`;

export function SignBox({
  field,
  state,
  strokes,
  isValid,
  drawn,
  isLocked,
  why,
  onSign,
}: {
  field: Field;
  state: BoxState;
  strokes: readonly Stroke[];
  /** Of a stored one: whether it still belongs to these answers. */
  isValid: boolean | null;
  /** Of a stored one: as it was drawn, where the server says it. */
  drawn: Drawn | null;
  /** The form is signed, and nobody has pressed Unlock. */
  isLocked: boolean;
  /** Why nobody can sign here now. */
  why: string | undefined;
  onSign: (strokes: readonly Stroke[]) => void;
}) {
  const inPractice = useInPractice();
  const { DateTimeSig, IsRequired } = field;
  const at = DateTimeSig ? inPractice(DateTimeSig) : null;
  const signed = ["Signed", at && shortDate(at.day), at && timeText(at.minutes)].filter(Boolean).join(" ");
  const about =
    state === "going"
      ? "This signature goes when the form is saved, as an answer was changed."
      : state !== "stored"
        ? undefined
        : isValid === false
          ? `${signed}. The signature no longer belongs to these answers.`
          : signed;
  const isStored = state === "stored" || state === "going";
  const label = `${nameOf(field)}${IsRequired ? " *" : ""}`;
  if (state === "stored" && drawn)
    return (
      <div className={styles.signed}>
        <div>
          <strong>{label}</strong>
          <Button why={why ?? (isLocked ? "It is signed." : undefined)} onPress={() => onSign([])}>
            Clear
          </Button>
        </div>
        <svg viewBox={`0 0 ${drawn.width} ${drawn.height}`} role="img" aria-label={`${label}, as it was signed`}>
          {drawn.strokes.map((stroke, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a stored signature never changes
            <path key={at} d={lineOf(stroke)} />
          ))}
        </svg>
        <p>{about}</p>
      </div>
    );
  return (
    <SignatureBox
      label={label}
      strokes={strokes}
      about={about}
      onChange={onSign}
      onClear={isStored && !isLocked ? () => onSign([]) : undefined}
      why={why ?? (isStored && isLocked ? "It is signed." : undefined)}
    />
  );
}
