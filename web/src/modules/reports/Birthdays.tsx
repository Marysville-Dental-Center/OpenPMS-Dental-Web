// SPDX-License-Identifier: AGPL-3.0-or-later
// Postcards from the report Birthdays: the practice's message, how the first one reads, and then the cards (butPostcards of FormRpBirthday).
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { PostPanel } from "../../app/post/PostPanel";
import { cardSheets } from "../../app/post/post";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { NoteField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { piecesOf, tags } from "./mail";
import type { ActionsProps, Work } from "./work";

const pref = "BirthdayPostcardMsg";

function Postcards({ running }: ActionsProps) {
  const { lists } = useLists("Prefs", "Clinics");
  const { open, close } = useSidePanel();
  const [table] = running.run?.Tables ?? [];
  const why = !table || !lists || running.words ? "The report isn't there yet." : undefined;
  const count = table?.Rows.length ?? 0;
  if (!table || !lists) return <Button why={why}>Postcards</Button>;
  const perSheet = Number(lists.Prefs.find(({ PrefName }) => PrefName === "RecallPostcardsPerSheet")?.ValueString);
  const print = (message: string) => {
    const { pieces, left } = piecesOf(table, message);
    void open(
      <PostPanel
        kind="postcards"
        pieces={pieces}
        left={left}
        log="BirthdayPostcards"
        sheetsFor={() => cardSheets(pieces, perSheet, lists)}
        onClose={close}
      />,
    );
  };
  return (
    <Button
      why={why ?? (count === 0 ? "Nobody has a birthday in this period." : undefined)}
      onPress={() =>
        void open(
          <Message
            stored={lists.Prefs.find(({ PrefName }) => PrefName === pref)?.ValueString ?? null}
            firstOf={(message) => piecesOf(table, message).pieces[0]?.body}
            onNext={print}
            onClose={close}
          />,
        )
      }
    >
      Postcards
    </Button>
  );
}

function Message({
  stored,
  firstOf,
  onNext,
  onClose,
}: {
  stored: string | null;
  firstOf: (message: string) => string | undefined;
  onNext: (message: string) => void;
  onClose: () => void;
}) {
  const [message, setMessage] = useState(stored ?? "");
  const [kept, setKept] = useState(stored);
  const { save, isSaving } = useSave("savePreferences");
  const memory = useQueryClient();
  const tell = useTell();
  const keep = async () => {
    const saved = await save({ Body: { Items: [{ PrefName: pref, ValueString: message, ValueOld: kept }] } });
    if (!saved.ok) {
      const { title, text } = troubleOf(saved.error);
      return tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    }
    setKept(message);
    void memory.invalidateQueries({ queryKey: ["getReferenceData", "Prefs"] });
    tell({ kind: "done", text: "The message is saved for everybody." });
  };
  const first = firstOf(message);
  return (
    <Panel
      title="Birthday Postcards"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" {...(!message.trim() && { why: "Enter a message." })} onPress={() => onNext(message)}>
            Next
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <NoteField
        label="Message"
        hint={`In place of ${tags.join(", ")} stand the patient's name and age.`}
        rows={6}
        value={message}
        onChange={setMessage}
      />
      <div>
        <Button
          busy={isSaving}
          {...(message === (kept ?? "") && { why: "It is saved already." })}
          onPress={() => void keep()}
        >
          Save Message
        </Button>
      </div>
      {first !== undefined && (
        <Section title="The first one reads">
          <p style={{ whiteSpace: "pre-wrap" }}>{first}</p>
        </Section>
      )}
    </Panel>
  );
}

export const birthdays: Work = { Actions: Postcards };
