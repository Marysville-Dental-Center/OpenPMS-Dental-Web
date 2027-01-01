// SPDX-License-Identifier: AGPL-3.0-or-later
// How long it is, and when the provider is needed: one cell for each step of the practice. A click on a cell turns it.
import { Button } from "../../../ui/Button";
import { cellsOf, patternOf } from "./draft";
import styles from "./Edit.module.css";

export function TimeBar({
  label,
  pattern,
  step,
  color,
  hasLength = true,
  readOnly = false,
  why,
  fault,
  onChange,
}: {
  label: string;
  pattern: string;
  step: number;
  /** Of the provider. */
  color: string;
  /** The second provider's is as long as the first one's. */
  hasLength?: boolean;
  readOnly?: boolean;
  /** Why it can't be made longer or shorter. */
  why?: string | undefined;
  fault?: string | null | undefined;
  onChange: (pattern: string) => void;
}) {
  const cells = cellsOf(pattern, step);
  const needed = cells.filter(Boolean).length * step;
  const minutes = cells.length * step;
  const turn = (at: number) =>
    onChange(
      patternOf(
        cells.map((is, index) => (index === at ? !is : is)),
        step,
      ),
    );
  const longer = (is: boolean) => onChange(patternOf(is ? [...cells, false] : cells.slice(0, -1), step));
  const blocked = why ? { why } : {};
  return (
    <fieldset className={styles.time}>
      <legend>{label}</legend>
      <div className={styles.length}>
        <span role="status">{`${hasLength ? `Length ${minutes} minutes, provider` : "Needed for"} ${needed}${hasLength ? "" : " minutes"}`}</span>
        {hasLength && (
          <>
            <Button
              icon="remove"
              iconOnly
              onPress={() => longer(false)}
              {...(cells.length <= 1 ? { why: "It can't be shorter." } : blocked)}
            >
              {`${step} minutes shorter`}
            </Button>
            <Button icon="add" iconOnly onPress={() => longer(true)} {...blocked}>
              {`${step} minutes longer`}
            </Button>
          </>
        )}
      </div>
      <div className={styles.cells}>
        {cells.map((is, at) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: each is a step of the time
            key={at}
            type="button"
            aria-pressed={is}
            aria-label={`Minute ${at * step} to ${(at + 1) * step}`}
            style={is ? { background: color } : undefined}
            disabled={readOnly}
            onClick={() => turn(at)}
          />
        ))}
      </div>
      {fault && (
        <p className={styles.fault} role="alert">
          {fault}
        </p>
      )}
    </fieldset>
  );
}
