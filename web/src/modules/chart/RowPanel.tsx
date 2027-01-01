// SPDX-License-Identifier: AGPL-3.0-or-later
// A row of the progress notes with all that is known of it, for looking. The places where these things are changed come later.
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { Button } from "../../ui/Button";
import { shortDate } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import { Later, later } from "./Later";
import { type Live, useNow } from "./live";
import { placeFor } from "./marking";
import { factsOfLine, groupOf, headOf, kindOf, longText, wholeNote } from "./rowFacts";
import { dateAndTime, signers } from "./rows";

export function RowPanel({ live, line: key }: { live: Live; line: string }) {
  const { open, close } = useSidePanel();
  const openPanel = useOpenPanel();
  const { PatNum, lines, lists } = useNow(live);
  const line = lines.get(key);
  if (!line)
    return (
      <Panel title="Progress Notes" onClose={close}>
        <p>This entry isn't there any more.</p>
      </Panel>
    );
  const { row } = line;
  const kind = kindOf(line);
  const notes = row.Procedure?.Notes ?? [];
  const group = groupOf(line, lines);
  const edit = placeFor(line, openPanel, PatNum);
  const text = longText(line);
  return (
    <Panel
      title={kind}
      about={headOf(line)}
      onClose={close}
      buttons={edit ? <Button onPress={edit}>{`Edit ${kind}`}</Button> : <Later kind="plain">{`Edit ${kind}`}</Later>}
    >
      <dl>
        {factsOfLine(line).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {text && <p>{text}</p>}
      {group.length > 0 && (
        <Section title="Procedures">
          <ul>
            {group.map((one) => (
              <li key={one.key}>
                <Button
                  kind="subtle"
                  onPress={() =>
                    void open(<RowPanel live={live} line={one.key} />, { name: `chart ${one.key}`, comesBack: true })
                  }
                >
                  {[shortDate(one.day), one.tooth && `#${one.tooth}`, one.surfaces, one.description]
                    .filter(Boolean)
                    .join(" ")}
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {row.Procedure ? (
        <Section title={notes.length > 1 ? "Notes, the newest first" : "Note"}>
          {row.Procedure.IsNoteLeftOut && <p>The note is still being loaded.</p>}
          {notes.length === 0 && !row.Procedure.IsNoteLeftOut && <p>No note.</p>}
          {notes.map((note) => (
            <div key={note.ProcNoteNum}>
              <p>
                {[dateAndTime(note.EntryDateTime), lists.user(note.UserNum)?.UserName].filter(Boolean).join(", ")}
                {signers(note, lists) ? `. Signed: ${signers(note, lists)}` : ""}
              </p>
              <p>{note.Note}</p>
            </div>
          ))}
        </Section>
      ) : (
        row.Note && (
          <Section title="Note">
            <p>{wholeNote(line)}</p>
            {row.IsNoteCut && <p>The text goes on. All of it is in the e-mail. {later}</p>}
          </Section>
        )
      )}
    </Panel>
  );
}
