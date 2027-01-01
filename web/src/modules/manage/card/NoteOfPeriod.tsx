// SPDX-License-Identifier: AGPL-3.0-or-later
// The note of the pay period on a time card. It is saved by itself when one leaves the field, so nobody has to think of it.
import { useEffect, useRef, useState } from "react";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { NoteField } from "../../../ui/Field";
import { cardWords } from "./refusals";

/** What separates two lines may be written in two ways. */
const plain = (text: string) => text.replaceAll("\r\n", "\n");

export function NoteOfPeriod({
  EmployeeNum,
  PayPeriodNum,
  stored,
  why,
  onSaved,
}: {
  EmployeeNum: number;
  PayPeriodNum: number;
  stored: string;
  /** Why this person can't change it. */
  why: string | undefined;
  onSaved: () => void;
}) {
  const tell = useTell();
  const { save, isSaving } = useSave("setPayPeriodNote", { hasOwnRule: true });
  const [typed, setTyped] = useState(plain(stored));
  const [trouble, setTrouble] = useState<string | null>(null);
  const before = useRef(plain(stored));
  const isUnsaved = typed !== before.current;
  // While it is being saved one may go on: what goes wrong then is said over the page.
  useUnsaved(isUnsaved && !isSaving);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  // Somebody else's note comes by itself, but never over what one is typing.
  useEffect(() => {
    const next = plain(stored);
    setTyped((now) => (now === before.current ? next : now));
    before.current = next;
  }, [stored]);
  const keep = async () => {
    if (!isUnsaved || isSaving || why !== undefined) return;
    const note = typed;
    const saved = await save({ Path: { PayPeriodNum }, Body: { EmployeeNum, Note: note } });
    if (!saved.ok) {
      if (isHere.current) setTrouble(cardWords(saved.error));
      else tell({ kind: "danger", text: `The note of the pay period: ${cardWords(saved.error)}` });
      return;
    }
    before.current = note;
    setTrouble(null);
    tell({ kind: "done", text: "The note is saved." });
    onSaved();
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only hears when the field within it is left
    <div onBlur={() => void keep()}>
      <NoteField
        label="Note"
        rows={1}
        value={typed}
        readOnly={why !== undefined}
        fault={trouble}
        hint={why}
        onChange={setTyped}
      />
    </div>
  );
}
