// SPDX-License-Identifier: AGPL-3.0-or-later
// On the page of a claim that isn't sent yet: its narrative is in no place where the payer reads it.
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import type { OpenNarrative } from "./narrative";

const letters = (count: number) => (count === 1 ? "1 character" : `${count} characters`);

export function NarrativeBar({
  open: { narrative, note, tooMany, noFile },
  blocked,
  onNote,
  onFile,
}: {
  open: OpenNarrative;
  /** Why the claim can't be changed now. */
  blocked: Blocked;
  /** Edit Claim opens with this note; Save keeps it. */
  onNote: (note: string) => void;
  onFile: (narrative: string) => void;
}) {
  const isBlocked = Boolean(blocked.needs || blocked.why);
  return (
    <Bar
      kind="warning"
      actions={
        <>
          <Button
            onPress={() => onNote(note)}
            {...(isBlocked
              ? blocked
              : tooMany > 0 && { why: `It is ${letters(tooMany)} too long, and a part of it doesn't count.` })}
          >
            Copy the narrative into the note
          </Button>
          {tooMany > 0 && (
            <Button onPress={() => onFile(narrative)} {...(isBlocked ? blocked : noFile && { why: noFile })}>
              Attach it as a file
            </Button>
          )}
        </>
      }
    >
      The narrative isn't in Claim Note yet. Where the payer wants one, the claim isn't sent until it is.
      {tooMany > 0 && ` With it the note is ${letters(tooMany)} longer than what reaches the payer.`}
    </Bar>
  );
}
