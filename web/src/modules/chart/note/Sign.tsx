// SPDX-License-Identifier: AGPL-3.0-or-later
// A box to sign a note in: what is drawn in it, whose signature it is, and what goes to the API. A group note has two, for two people.
import { useState } from "react";
import { type ChangeOfUser, useSigner } from "../../../app/Signer";
import { useSession } from "../../../app/session";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { SignatureBox, type Stroke, signatureOf } from "../../../ui/SignatureBox";
import type { Lists } from "../lists";
import styles from "./Note.module.css";
import { maySignNotes } from "./rights";
import type { NoteSignature } from "./useNoteSaves";

const nothing: readonly Stroke[] = [];

export interface Signing {
  strokes: readonly Stroke[];
  sign: (strokes: readonly Stroke[]) => void;
  /** The stored signature is to go. */
  isCleared: boolean;
  clearStored: () => void;
  change: ChangeOfUser;
  /** Who signs here: who has signed in for it, or who is signed in. */
  user: { UserNum: number; UserName: string };
  isSigned: boolean;
  /** For the save. Nothing when the box is as it was. */
  signature: NoteSignature | undefined;
  /** It is saved: the box is empty again, and the other person's sign-in has ended with it. */
  used: () => void;
}

export function useSigning(): Signing {
  const { User } = useSession().session;
  const [strokes, sign] = useState(nothing);
  const [isCleared, setCleared] = useState(false);
  const change = useSigner(() => sign(nothing));
  const isSigned = strokes.length > 0;
  return {
    strokes,
    sign,
    isCleared,
    clearStored: () => setCleared(true),
    change,
    user: change.signer?.User ?? User,
    isSigned,
    // Without a stroke it takes the stored one away.
    signature: isSigned ? signatureOf(strokes) : isCleared ? { Strokes: [] } : undefined,
    used: () => {
      sign(nothing);
      setCleared(false);
      change.used();
    },
  };
}

export const onlyProviders = "Notes can only be signed by providers.";

/** A signature that the note has. */
export interface Stored {
  UserNum: number | null;
  day: string | null;
  /** False: something was changed since, so it doesn't hold any more. Null: this server can't tell. */
  isValid: boolean | null;
}

/** What stands in the box while nobody signs anew. */
export function storedText(stored: Stored | null, lists: Lists, isTextChanged: boolean): string | undefined {
  if (!stored) return undefined;
  const by = [lists.user(stored.UserNum)?.UserName, shortDate(stored.day)].filter(Boolean).join(", ");
  if (isTextChanged) return `Signed by ${by}. The text has changed since, so this signature goes.`;
  return stored.isValid === false ? `Signed by ${by}, but it doesn't fit the note any more.` : `Signed by ${by}`;
}

export function SignBox({
  signing,
  lists,
  label,
  stored = null,
  isTextChanged = false,
  why,
  isOwnOnly,
}: {
  signing: Signing;
  lists: Lists;
  label: string;
  stored?: Stored | null;
  isTextChanged?: boolean;
  /** Why nobody can sign here. */
  why?: string | undefined;
  /** Only who is signed in can sign: no Change User. */
  isOwnOnly?: boolean;
}) {
  const { change, user } = signing;
  const mayUser = maySignNotes(lists, user.UserNum);
  const shown = signing.isCleared ? null : stored;
  return (
    <div className={styles.sign}>
      <SignatureBox
        // Whose signature the note has already, the box itself says.
        label={shown && !signing.isSigned ? label : `${label}: ${user.UserName}`}
        strokes={signing.strokes}
        onChange={signing.sign}
        about={storedText(shown, lists, isTextChanged)}
        onClear={shown && !isTextChanged ? signing.clearStored : undefined}
        why={why ?? (mayUser ? undefined : onlyProviders)}
        actions={!isOwnOnly && !why && <Button onPress={change.open}>Change User</Button>}
      />
      {change.form}
    </div>
  );
}
