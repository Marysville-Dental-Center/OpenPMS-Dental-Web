// SPDX-License-Identifier: AGPL-3.0-or-later
// The treatment note of the patient, typed beside the page. When a colleague has changed it meanwhile, both texts stand here.
import { useState } from "react";
import { ask } from "../../../api/client";
import { useForm } from "../../../app/form";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { NoteField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import { type Live, useNow } from "../live";
import { useChartSaves } from "../saves";
import { mergedNote, plain } from "./merge";
import styles from "./Note.module.css";

export function useTreatmentNote(live: Live): () => void {
  const { open } = useSidePanel();
  return () => void open(<TreatmentNotePanel live={live} />, { name: "treatment note", comesBack: true });
}

const storedOf = (Treatment: string, etag: string | undefined) => ({ fields: { Treatment: plain(Treatment) }, etag });

function TreatmentNotePanel({ live }: { live: Live }) {
  const { close } = useSidePanel();
  const { PatNum, treatment, noteETag } = useNow(live);
  const { save } = useSave("updatePatientNote");
  const { screens, readAgain, done } = useChartSaves();
  /** What was read after a refusal, until the page has it too. */
  const [read, setRead] = useState<{ now: ReturnType<typeof storedOf>; before: string | undefined } | null>(null);
  const form = useForm({
    stored: read && read.before === noteETag ? read.now : storedOf(treatment, noteETag),
    isNew: false,
    check: () => ({}),
    send: async ({ Treatment }, _, etag) =>
      await save({ Path: { PatNum }, Body: { Treatment } }, { ...(etag && { etag }), screens: screens() }),
    readAgain: async () => {
      readAgain();
      try {
        const { data, etag } = await ask("getPatientNote", { Path: { PatNum } });
        const now = storedOf(data.Treatment ?? "", etag ?? undefined);
        setRead({ now, before: noteETag });
        return now;
      } catch {
        return undefined;
      }
    },
  });
  const { mine, before, isUnsaved } = form;
  /** What one began from. */
  const [begun, setBegun] = useState(before.Treatment);
  if (!isUnsaved && begun !== before.Treatment) setBegun(before.Treatment);
  const isTheirs = isUnsaved && begun !== before.Treatment;
  return (
    <Panel
      title="Treatment Note"
      about="Shows beside the teeth"
      onClose={close}
      onSave={async () => {
        if (!isUnsaved) {
          close();
          return true;
        }
        const isSaved = await form.save();
        if (isSaved) {
          done("Treatment note: saved.");
          close();
        }
        return isSaved;
      }}
      isSaving={form.isSaving}
      isUnsaved={isUnsaved}
      message={form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
    >
      <NoteField
        kind="ChartTreatment"
        label="Treatment Note"
        rows={12}
        value={mine.Treatment}
        onChange={form.take("Treatment")}
      />
      {isTheirs && (
        <Section
          title="Their note"
          actions={
            <>
              <Button
                onPress={() => {
                  form.set({ Treatment: mergedNote(before.Treatment, begun, mine.Treatment) });
                  setBegun(before.Treatment);
                }}
              >
                Join Both
              </Button>
              <Button onPress={() => form.set({ Treatment: before.Treatment })}>Keep Theirs</Button>
            </>
          }
        >
          <p className={styles.words}>{before.Treatment || "(empty)"}</p>
        </Section>
      )}
    </Panel>
  );
}
