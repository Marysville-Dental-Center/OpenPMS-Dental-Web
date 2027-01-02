// SPDX-License-Identifier: AGPL-3.0-or-later
// What waits on a patient's forms, above the list that it belongs to, with the way to where staff decide.
import { useRouter } from "@tanstack/react-router";
import { Button } from "../ui/Button";
import styles from "./FromForms.module.css";
import { type FormWaits, isAny, type Kind, kinds, notInChart, toLookAt } from "./healthWaiting";

export function ToForm({ of: { address, isSeveral } }: { of: FormWaits }) {
  const router = useRouter();
  if (!address) return null;
  return (
    <Button kind="link" onPress={() => router.history.push(address)}>
      {isSeveral ? "Look at the forms" : "Look at the form"}
    </Button>
  );
}

/** `only`: of this list. Without it all three, each with its name. Words of a sentence, so that it may stand in the head of a panel too. */
export function FromForms({ of, only }: { of: FormWaits; only?: Kind }) {
  if (of.is === "failed")
    return (
      <Button kind="danger" icon="warning" onPress={of.readAgain}>
        What waits on forms couldn't be read: try again
      </Button>
    );
  const shown = (only ? [only] : kinds).filter((kind) => isAny(of.of[kind]));
  if (shown.length === 0) return null;
  const line = (kind: Kind, words: string, names: readonly string[]) =>
    names.length > 0 && (
      <span key={`${kind} ${words}`}>
        {!only && `${kind}: `}
        {words}: <strong>{names.join(", ")}</strong>
      </span>
    );
  return (
    <span className={styles.waits}>
      {shown.flatMap((kind) => [line(kind, notInChart, of.of[kind].missing), line(kind, toLookAt, of.of[kind].other)])}
      <ToForm of={of} />
    </span>
  );
}
