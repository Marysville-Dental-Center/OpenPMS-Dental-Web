// SPDX-License-Identifier: AGPL-3.0-or-later
// On the page of a claim that isn't sent yet: its narrative is in no place where the payer reads it.
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { longestNote, type OpenNarrative } from "./narrative";

export function NarrativeBar({
  open: { narrative, note, tooMany, fits, room, noFile },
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
              : !fits && {
                  why: `A note has ${longestNote} characters at most, and a part of the narrative doesn't count.`,
                })}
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
      {tooMany > 0 &&
        (room < longestNote
          ? ` With it the note has ${note.length} characters, and only the first ${room} reach the payer.`
          : ` With it the note would have ${note.length} characters, and ${longestNote} are the most.`)}
    </Bar>
  );
}
