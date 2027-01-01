// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes a text to a contact, or says why none can go to them.
import { useQueryClient } from "@tanstack/react-query";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useApi } from "../../app/data";
import { OpenSend, sendThisToo } from "../../app/open";
import { useUnsaved } from "../../app/panel";
import { useRights } from "../../app/rights";
import { textOf, useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { ChoiceField, NoteField, TextField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import styles from "./Contact.module.css";
import { wordsFor } from "./parts";
import { composed, lengthOf, mayText, type Outcome, outcomeOf, refusalOf } from "./texts";
import { useReread } from "./use-contact";
import { type Around, type Contact, oneLine, phoneText } from "./words";

const hint = "Keep health details out of texts: they are not private.";

export function TextCard({
  contact,
  around,
  isFirst,
  onOpenChart,
}: {
  contact: Contact;
  around: Around;
  /** The keyboard begins here. */
  isFirst: boolean;
  onOpenChart: () => void;
}) {
  const { ContactNum, Phone, PatNum } = contact;
  const { missing, may } = useRights();
  const [words, setWords] = useState("");
  const [line, setLine] = useState<number>();
  const [{ outcome, at }, setCame] = useState<{ outcome?: Outcome | undefined; at: number }>({ at: 0 });
  const setOutcome = (next: Outcome | undefined) => setCame({ outcome: next, at: Date.now() });
  const [isAsking, setAsking] = useState(false);
  /** One that may have gone. */
  const [open] = useState(() => new OpenSend());
  const ask = useAsk();
  const box = useRef<HTMLDivElement>(null);
  const memory = useQueryClient();
  const reread = useReread();
  const send = useSave("sendCommText", { hasOwnRule: true });
  const fill = useSave("previewWorkflowTemplate");
  const check = useApi("checkCommTextable", { Query: { ContactNum } }, { isOn: may("TextMessageView") });
  const known = useApi("listCommLines", {}).data?.data.Items;
  const lines = (known ?? []).filter(({ CanText, State }) => CanText && State !== "Disabled");
  const templates = (useApi("listWorkflowTemplates", { Query: { Channel: "Text" } }).data?.data.Items ?? []).toSorted(
    (one, other) => (one.Name ?? "").localeCompare(other.Name ?? "", "en-US"),
  );
  useUnsaved(words.trim() !== "" && !send.isSaving);
  useEffect(() => {
    if (isFirst) box.current?.querySelector("textarea")?.focus();
  }, [isFirst]);

  const length = lengthOf(words);
  // The next check knows better than the text that was refused before it.
  const state = mayText(
    check.data?.data,
    check.dataUpdatedAt > at ? undefined : outcome?.refused,
    known?.some(({ CanText }) => CanText),
  );
  const isBlocked = length.isEmpty || length.isProblem || state.isBlocked;
  const from = lines.find(({ LineNum }) => LineNum === line) ?? lines.find((one) => one.IsDefaultForTexts) ?? lines[0];
  const sendIt = async () => {
    if (isBlocked || send.isSaving) return;
    const inputs = {
      Body: {
        ContactNum,
        Body: composed(words),
        ...(lines.length > 1 && from && { LineNum: from.LineNum }),
        ...(state.isQuiet && { AllowQuietHours: true }),
      },
    };
    const all = textOf(inputs);
    if (open.isAnother(all) && !(await ask(sendThisToo))) return;
    const saved = await send.save(inputs);
    open.went(all, saved.ok ? null : saved.error);
    const came = saved.ok ? outcomeOf(saved.data, around) : refusalOf(saved.error);
    setOutcome(came);
    if (came.isDone) setWords("");
    if (saved.ok) await reread();
    else void memory.invalidateQueries({ queryKey: ["checkCommTextable"] });
  };
  const use = async (TemplateNum: number, Body: string) => {
    let text = Body;
    if (PatNum) {
      const filled = await fill.save({ Path: { TemplateNum }, Body: { PatNum } });
      if (!filled.ok) {
        setOutcome({ message: wordsFor(filled.error), isProblem: true, isDone: false });
        return;
      }
      text = filled.data.Body;
    }
    setWords((before) => (before.trim() ? `${before.trimEnd()}\n${text}` : text));
    setOutcome(undefined);
  };
  const said = outcome?.message || state.message;
  const isProblem = outcome?.message ? outcome.isProblem : state.isProblem;
  return (
    <Card title="Send a text" actions={<span className={styles.quiet}>{`To ${phoneText(Phone)}`}</span>}>
      <div ref={box} className={styles.text}>
        {state.reason ? (
          <>
            <p>{state.reason}</p>
            {state.isInChart && PatNum && <Button onPress={onOpenChart}>Open chart</Button>}
            {words && <NoteField label="What was typed" value={words} onChange={setWords} readOnly rows={2} />}
          </>
        ) : (
          <>
            {/* Enter is a new line here; Ctrl and Enter sends. */}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: only listens for the keys of the field in it */}
            <div
              onKeyDown={(event: KeyboardEvent) => {
                if (event.key !== "Enter" || !event.ctrlKey) return;
                event.preventDefault();
                void sendIt();
              }}
            >
              <NoteField
                label="Text"
                labelHidden
                rows={2}
                value={words}
                readOnly={send.isSaving}
                onChange={(next) => {
                  setWords(next);
                  if (outcome?.message) setCame({ outcome: { ...outcome, message: "" }, at });
                }}
              />
            </div>
            <div className={styles.row}>
              {templates.length > 0 && (
                <MenuButton
                  busy={fill.isSaving}
                  {...missing("TextMessageSend")}
                  entries={templates.map(({ TemplateNum, Name, Body }) => ({
                    text: oneLine(Name, 100) || `Template ${TemplateNum}`,
                    ...(!PatNum &&
                      Body.includes("{") && {
                        why: "This template fills in a patient's details: link the contact to a chart first.",
                      }),
                    onSelect: () => void use(TemplateNum, Body),
                  }))}
                >
                  Template
                </MenuButton>
              )}
              {lines.length > 1 && from && (
                <ChoiceField
                  label="From"
                  labelHidden
                  value={from.LineNum}
                  choices={lines.map(({ LineNum, Name }) => ({ value: LineNum, text: oneLine(Name, 100) }))}
                  onChange={setLine}
                />
              )}
              <span className={length.isProblem ? styles.problem : styles.quiet}>{length.words}</span>
              <span className={styles.end}>
                <Button
                  busy={send.isSaving}
                  why={
                    length.isEmpty
                      ? "Write the text first."
                      : length.isProblem
                        ? length.words
                        : state.isBlocked
                          ? state.message
                          : undefined
                  }
                  {...missing("TextMessageSend")}
                  onPress={() => void sendIt()}
                >
                  {state.isQuiet ? "Send anyway" : "Send text"}
                </Button>
              </span>
            </div>
          </>
        )}
        <div className={styles.row}>
          <span role="status" className={isProblem ? styles.problem : styles.quiet}>
            {said || hint}
          </span>
          {!state.reason && !isAsking && (
            <span className={styles.end}>
              <Button kind="subtle" {...missing("TextMessageSend")} onPress={() => setAsking(true)}>
                Asked not to be texted?
              </Button>
            </span>
          )}
        </div>
        {isAsking && !state.reason && Phone && (
          <OptOut
            phone={Phone}
            onClose={() => setAsking(false)}
            onDone={() => {
              setAsking(false);
              setOutcome({ message: "", isProblem: false, isDone: false, refused: "opted_out" });
              void reread();
            }}
          />
        )}
      </div>
    </Card>
  );
}

/** They said so on the phone or here. Only they can take it back. */
function OptOut({ phone, onDone, onClose }: { phone: string; onDone: () => void; onClose: () => void }) {
  const [how, setHow] = useState("");
  const [fault, setFault] = useState<string>();
  const { save, isSaving } = useSave("createCommOptOut");
  const record = async () => {
    if (isSaving) return;
    const saved = await save({
      Body: { Channel: "Text", Address: phone, State: "OptedOut", ...(how.trim() && { Note: how.trim() }) },
    });
    if (saved.ok) onDone();
    else setFault(wordsFor(saved.error));
  };
  return (
    <div className={styles.row}>
      <TextField
        label="How did they ask?"
        letters={30}
        maxLength={500}
        value={how}
        onChange={setHow}
        fault={fault}
        hint="Only a START texted from their phone turns texts back on."
        onKeyDown={(event) => {
          if (event.key === "Enter") void record();
          else if (event.key === "Escape") onClose();
        }}
      />
      <Button kind="primary" busy={isSaving} onPress={() => void record()}>
        Record
      </Button>
      <Button onPress={onClose}>Cancel</Button>
    </div>
  );
}
