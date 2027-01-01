// SPDX-License-Identifier: AGPL-3.0-or-later
// The two notes about the family's money, written where they stand: leaving the field saves. They are the guarantor's, whichever member is open.
import { type FocusEvent, useEffect, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { type Begun, useBegun } from "../../app/begun";
import { useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { isInDoubt } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { NoteField } from "../../ui/Field";
import styles from "./Account.module.css";
import { wordsOf } from "./claims/FinalizePayment";
import { type FamilyNote, useNoteSaves } from "./note-saves";
import { withLines } from "./words";

export function Notes({ answer: { PatNum, Family, PatientNote } }: { answer: Schemas["AccountModule"] }) {
  const guarantor = Family?.Guarantor ?? PatNum;
  const urgent = Family?.Members.find((one) => one.PatNum === guarantor)?.FamFinUrgNote ?? "";
  return (
    <Card title="Notes">
      <div className={styles.notes}>
        <Note key={`urgent ${guarantor}`} of="urgent" guarantor={guarantor} name="Fam Urgent Fin Note" text={urgent} />
        <Note
          key={`financial ${guarantor}`}
          of="financial"
          guarantor={guarantor}
          name="Family Financial Notes"
          text={PatientNote?.FamFinancial ?? ""}
        />
      </div>
    </Card>
  );
}

/** A long one scrolls by itself. In the financial notes the newest is written at the end, so they open there. */
function Note({
  of,
  guarantor,
  name,
  text: stored,
}: {
  of: FamilyNote;
  guarantor: number;
  name: string;
  text: string;
}) {
  const text = withLines(stored);
  const startsAtEnd = of === "financial";
  const save = useNoteSaves();
  const { missing } = useRights();
  const blocked = missing("AccountModule");
  const [typed, setTyped] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  const [trouble, setTrouble] = useState<{ text: string; isDoubt: boolean } | { theirs: string } | null>(null);
  const isOpen = typed !== null;
  const { from, isOther, refused }: Begun<string> = useBegun(isOpen, text);
  const isChanged = isOpen && typed !== from;
  /** What a colleague has written meanwhile, whether the page heard of it or the save did. */
  const theirs = isOther ? text : trouble && "theirs" in trouble ? trouble.theirs : null;
  useUnsaved(isChanged);

  const box = useRef<HTMLElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: with another text again
  useEffect(() => {
    if (startsAtEnd && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [text, startsAtEnd, isOpen]);
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = isOpen ? field.current?.querySelector("textarea") : null;
    if (!area) return;
    area.focus();
    const at = startsAtEnd ? area.value.length : 0;
    area.setSelectionRange(at, at);
    if (startsAtEnd) area.scrollTop = area.scrollHeight;
  }, [isOpen, startsAtEnd]);

  const end = () => {
    setTyped(null);
    setTrouble(null);
  };
  const keep = async () => {
    if (typed === null || isSaving) return;
    if (!isChanged) return end();
    setTrouble(null);
    setSaving(true);
    const saved = await save(of, guarantor, { text: typed, before: theirs ?? from });
    setSaving(false);
    if (saved.ok) return end();
    refused(saved.error);
    if (saved.theirs !== undefined) setTrouble({ theirs: saved.theirs });
    else if (isInDoubt(saved.error))
      setTrouble({ text: "No answer came, so the note may be saved already. Press Save again to see.", isDoubt: true });
    else setTrouble({ text: wordsOf(saved.error), isDoubt: false });
  };
  const leave = (event: FocusEvent<HTMLElement>) => {
    // To the buttons here, or to another window: one comes back. After a refusal somebody decides.
    if (event.currentTarget.contains(event.relatedTarget) || !document.hasFocus()) return;
    if (!isChanged) end();
    else if (!trouble && theirs === null) void keep();
  };

  if (!isOpen)
    return (
      <div>
        <div className={styles.noteHead}>
          <span>{name}</span>
          <Button
            kind="subtle"
            icon="edit"
            iconOnly
            {...(blockedText(blocked) ? blocked : {})}
            onPress={() => setTyped(text)}
          >
            {`Edit ${name}`}
          </Button>
        </div>
        {text.trim() ? (
          <section
            ref={box}
            aria-label={name}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: so that the arrow keys scroll a long one
            tabIndex={0}
            className={of === "urgent" ? `${styles.note} ${styles.urgent}` : styles.note}
          >
            {text}
          </section>
        ) : (
          <span className={styles.nothing}>Nothing entered</span>
        )}
      </div>
    );
  return (
    // A click beside the words of the quick notes stays in here, and doesn't leave the note.
    <section aria-label={`${name}, being written`} tabIndex={-1} onBlur={leave}>
      <div ref={field}>
        <NoteField kind="FinancialNotes" label={name} rows={6} value={typed} readOnly={isSaving} onChange={setTyped} />
      </div>
      {theirs !== null && (
        <Bar kind="warning">{`Someone else changed this note meanwhile. Stored now: ${theirs || "nothing"}`}</Bar>
      )}
      {trouble && "text" in trouble && theirs === null && (
        <Bar kind={trouble.isDoubt ? "warning" : "danger"}>{trouble.text}</Bar>
      )}
      <div className={styles.noteEnd}>
        <Button busy={isSaving} aria={{ "aria-label": `Save ${name}` }} onPress={() => void keep()}>
          {theirs === null ? "Save" : "Save mine"}
        </Button>
        <Button kind="subtle" aria={{ "aria-label": `Leave ${name} as it was` }} onPress={end}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
