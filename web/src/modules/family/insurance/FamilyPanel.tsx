// SPDX-License-Identifier: AGPL-3.0-or-later
// What the panels of insurance have in common: the family as the page has it, and a choice in which each line says more than a name.
import { type ReactNode, useId } from "react";
import type { Schemas } from "../../../api/types";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { type OnScreen, useFamily } from "../data";
import type { Lists } from "../lists";
import { NotAuthorized } from "../lock";
import styles from "./Insurance.module.css";

export interface OfPatient {
  PatNum: number;
  onClose: () => void;
}

export interface Given {
  answer: Schemas["FamilyModule"];
  lists: Lists;
  onScreen: OnScreen;
  onClose: () => void;
}

export function FamilyPanel({
  PatNum,
  title,
  onClose,
  children,
}: OfPatient & { title: string; children: (given: Given) => ReactNode }) {
  const { lists, answer, lock, trouble, onScreen } = useFamily(PatNum, { isBeside: true });
  if (lists && answer) return children({ answer, lists, onScreen, onClose });
  return (
    <Panel title={title} onClose={onClose}>
      {lock ? (
        <NotAuthorized lock={lock} />
      ) : trouble ? (
        <NotNow error={trouble.error} onRetry={trouble.again} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

export const NotNow = ({ error, onRetry }: { error: unknown; onRetry: () => void }) => (
  <Failed title="This cannot be shown now." onRetry={onRetry}>
    <p>{troubleOf(error).title}</p>
  </Failed>
);

/**
 * Closes the panel; asks first when a form in it has something that isn't saved (`useUnsaved`). For the `onClose` of a `Panel` too that doesn't
 * know it by its own `isUnsaved`: then its X and Escape ask as well.
 */
export function useLeave(onClose: () => void): () => void {
  const { mayLeave } = useSidePanel();
  return () => void mayLeave().then((isFree) => isFree && onClose());
}

export const Cancel = ({ onClose }: { onClose: () => void }) => <Button onPress={useLeave(onClose)}>Cancel</Button>;

export const faultText = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};
/** With one full stop at its end, whether there was one or not. */
export const faultSentence = (error: unknown): string => faultText(error).replace(/\.?$/, ".");

export interface Option<T> {
  value: T;
  title: string;
  about?: string;
  /** Why it can't be chosen. */
  why?: string | undefined;
}

/** One of a few that need a second line. Arrow keys choose, as with every group of the kind. */
export function Options<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className={styles.options}>
      <legend>{label}</legend>
      {options.map((one) => (
        <label key={one.value} className={styles.option}>
          <input
            type="radio"
            name={name}
            checked={one.value === value}
            disabled={one.why !== undefined}
            onChange={() => onChange(one.value)}
          />
          <span>
            <strong>{one.title}</strong>
            {(one.why || one.about) && <span className={styles.quiet}>{one.why ?? one.about}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
