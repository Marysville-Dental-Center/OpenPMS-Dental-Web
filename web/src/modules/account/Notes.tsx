// SPDX-License-Identifier: AGPL-3.0-or-later
// The two notes about the family's money. They can be read; writing comes later.
import { useEffect, useRef } from "react";
import type { Schemas } from "../../api/types";
import { Card } from "../../ui/Card";
import styles from "./Account.module.css";
import { withLines } from "./words";

export function Notes({ answer: { Family, PatientNote } }: { answer: Schemas["AccountModule"] }) {
  const urgent = Family?.Members.find((one) => one.PatNum === Family.Guarantor)?.FamFinUrgNote ?? "";
  return (
    <Card title="Notes">
      <dl className={styles.notes}>
        <dt>Fam Urgent Fin Note</dt>
        <dd>
          <Note name="Fam Urgent Fin Note" text={urgent} isUrgent />
        </dd>
        <dt>Family Financial Notes</dt>
        <dd>
          <Note name="Family Financial Notes" text={PatientNote?.FamFinancial ?? ""} startsAtEnd />
        </dd>
      </dl>
    </Card>
  );
}

/** A long one scrolls by itself. `startsAtEnd`: there the newest is written at the end. */
function Note({
  name,
  text,
  isUrgent = false,
  startsAtEnd = false,
}: {
  name: string;
  text: string;
  isUrgent?: boolean;
  startsAtEnd?: boolean;
}) {
  const box = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: with another text again
  useEffect(() => {
    if (startsAtEnd && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, startsAtEnd]);
  if (!text.trim()) return <span className={styles.nothing}>Nothing entered</span>;
  return (
    <section
      ref={box}
      aria-label={name}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: so that the arrow keys scroll a long one
      tabIndex={0}
      className={isUrgent ? `${styles.note} ${styles.urgent}` : styles.note}
    >
      {withLines(text)}
    </section>
  );
}
