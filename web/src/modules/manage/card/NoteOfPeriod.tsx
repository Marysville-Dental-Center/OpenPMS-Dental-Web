// SPDX-License-Identifier: AGPL-3.0-or-later
// The note of the pay period on a time card. It is saved by itself when one leaves the field, so nobody has to think of it.
import { useEffect, useRef, useState } from "react";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { isForSignIn, useSignedInAgain } from "../../../app/whosePage";
import { useAsk } from "../../../ui/Dialog";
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
  onSaved: () => Promise<unknown>;
}) {
  const tell = useTell();
  const ask = useAsk();
  const { save, isSaving } = useSave("setPayPeriodNote", { hasOwnRule: true, isAside: true });
  /** What one has typed, and what stood there when one began. Nothing: it shows what is stored. */
  const [own, setOwn] = useState<{ note: string; over: string } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  /** The sign-in had ended when it was to be saved. */
  const [isWaiting, setWaiting] = useState(false);
  const now = plain(stored);
  const typed = own?.note ?? now;
  const isUnsaved = typed !== now;
  // While it is being saved one may go on: what goes wrong then is said over the page.
  useUnsaved(isUnsaved && !isSaving);
  const isHere = useRef(true);
  const isAsking = useRef(false);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  /** Somebody else's note, written while one typed, is never replaced unasked. */
  const mayReplace = async (): Promise<boolean> => {
    isAsking.current = true;
    const isSure = await ask({
      title: "Replace the note?",
      text: `Somebody else changed it while it was open here. Stored now: ${now || "(nothing)"}`,
      yes: "Replace",
      isCareful: true,
    });
    isAsking.current = false;
    return isSure;
  };
  const keep = async () => {
    if (!own || isSaving || isAsking.current || why !== undefined) return;
    if (!isUnsaved) return setOwn(null);
    // Without a question it goes out at once: who leaves the field for another page is not asked about it.
    if (own.over !== now && !(await mayReplace())) return;
    const note = typed;
    const saved = await save({ Path: { PayPeriodNum }, Body: { EmployeeNum, Note: note } });
    setWaiting(!saved.ok && isForSignIn(saved.error));
    if (!saved.ok) {
      if (isHere.current) setTrouble(cardWords(saved.error));
      else tell({ kind: "danger", text: `The note of the pay period: ${cardWords(saved.error)}` });
      return;
    }
    setTrouble(null);
    tell({ kind: "done", text: "The note is saved." });
    await onSaved();
    // What was typed meanwhile stays.
    setOwn((mine) => (mine?.note === note ? null : mine && { ...mine, over: note }));
  };
  useSignedInAgain(isWaiting, () => void keep());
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
        onChange={(note) => setOwn({ note, over: own?.over ?? now })}
      />
    </div>
  );
}
