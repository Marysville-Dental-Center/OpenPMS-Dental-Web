// SPDX-License-Identifier: AGPL-3.0-or-later
// How long a visit is, and when the provider is there: longer and shorter by a step, and a click on a step turns it.
import { Button } from "../../ui/Button";
import { mostSteps, turned, withLength } from "./pattern";
import styles from "./Setup.module.css";

export function PatternField({
  label,
  steps,
  minutes,
  none,
  readOnly,
  onChange,
}: {
  label: string;
  /** One letter for each step. */
  steps: string;
  /** Of one step. */
  minutes: number;
  /** What no pattern means. */
  none: string;
  readOnly?: boolean;
  onChange: (steps: string) => void;
}) {
  return (
    <fieldset className={styles.ticks} disabled={readOnly}>
      <legend>{label}</legend>
      <div className={styles.line}>
        <span role="status">{steps ? `${steps.length * minutes} minutes` : none}</span>
        {!readOnly && (
          <>
            <Button
              icon="remove"
              iconOnly
              {...(steps.length === 0 && { why: "It has no time." })}
              onPress={() => onChange(withLength(steps, steps.length - 1))}
            >
              {`${minutes} minutes shorter`}
            </Button>
            <Button
              icon="add"
              iconOnly
              {...(steps.length >= mostSteps && { why: "It can't be longer." })}
              onPress={() => onChange(withLength(steps, steps.length + 1))}
            >
              {`${minutes} minutes longer`}
            </Button>
            {steps && (
              <Button kind="subtle" onPress={() => onChange("")}>
                Clear
              </Button>
            )}
          </>
        )}
      </div>
      {steps && (
        <div className={styles.steps}>
          {[...steps].map((one, at) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: a step is its place
              key={at}
              type="button"
              className={one === "X" ? styles.provider : styles.step}
              aria-pressed={one === "X"}
              aria-label={`Minute ${at * minutes}: ${one === "X" ? "with the provider" : "without the provider"}`}
              onClick={() => onChange(turned(steps, at))}
            >
              {one}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
