// SPDX-License-Identifier: AGPL-3.0-or-later
// A text to the patient: to the contact of the CRM that is linked to them, else to the mobile number of their chart.
import { type ReactNode, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { mayHaveGone, OpenSend, saysSo, sendThisToo } from "../../app/open";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { ChoiceField, NoteField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { Loading, Locked } from "../../ui/States";
import styles from "./Communication.module.css";
import { failedBecause, phoneText } from "./line";
import { isQuietHours, longest, refusalOf, verdictOf } from "./sending";

type Contact = Schemas["CommContact"];

/** What stands around it: a card of a page, or a panel with the buttons in its foot. */
export type TextShell = (parts: {
  fields: ReactNode;
  /** Not there while none can be sent. */
  buttons: ReactNode;
  isUnsaved: boolean;
}) => ReactNode;
const inCard: TextShell = ({ fields, buttons }) => (
  <Card title="Send a text" icon="text">
    <div className={styles.fields}>
      {fields}
      {buttons && <div className={styles.buttons}>{buttons}</div>}
    </div>
  </Card>
);

export function SendText({
  PatNum,
  patient,
  isReady,
  contacts,
  contact,
  onContact,
  onSent,
  shell = inCard,
}: {
  PatNum: number;
  patient: { name: string; phone: string; isTextOk: string | undefined };
  /** It is known to whom it goes. Before that nothing is written: the same text to another number would be another text. */
  isReady: boolean;
  contacts: readonly Contact[];
  contact: Contact | undefined;
  onContact: (ContactNum: number) => void;
  onSent: (text: Schemas["CommText"]) => void;
  shell?: TextShell;
}) {
  const rights = useRights();
  const blocked = rights.missing("TextMessageSend");
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const noContacts = rights.missing("CommContacts");
  const ask = useAsk();
  const tell = useTell();
  const { save, isSaving } = useSave("sendCommText", { hasOwnRule: true });
  const [words, setWords] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const whom = contact ? { ContactNum: contact.ContactNum } : { PatNum };
  const check = useApi(
    "checkCommTextable",
    { Query: whom },
    {
      isOn: isReady && rights.isKnown && !isBlocked && rights.may("TextMessageView"),
      old: { types: ["comm.text.*", "comm.optout.*", "comm.settings.*", "patient.*"] },
    },
  );
  const templates = (
    useApi("listWorkflowTemplates", { Query: { Channel: "Text" } }, { isOn: rights.isKnown && !isBlocked }).data?.data
      .Items ?? []
  ).toSorted((one, other) => (one.Name ?? "").localeCompare(other.Name ?? "", "en-US"));
  const { save: fill, isSaving: isFilling } = useSave("previewWorkflowTemplate");
  useUnsaved(words.trim() !== "");
  /** What was agreed to send at this hour. Sent again, it must be the same to the letter to be sent only once. */
  const agreed = useRef<string | null>(null);
  /** What went without that and got no answer. It goes again as it was, also when the quiet hours have begun meanwhile. */
  const plain = useRef(new Set<string>());
  /** One that may have gone. */
  const [open] = useState(() => new OpenSend());

  const { stop, about, isQuiet } = verdictOf(check.data?.data);
  const count = words.length;
  const isLong = count > longest;

  const send = async () => {
    const Body = words.trim();
    if (!Body || isLong || stop || isSaving) return;
    setMessage(null);
    const inputs = (isAgreed: boolean) => ({
      Body: { ...whom, Body, ...(isAgreed && { AllowQuietHours: true }) },
    });
    const text = JSON.stringify(inputs(true));
    const sendsAnyway = () =>
      ask({
        title: "Send during quiet hours?",
        text: "The practice's automatic texts are held until the quiet hours end.",
        yes: "Send anyway",
        no: "Not now",
      });
    if (agreed.current !== text) {
      agreed.current = null;
      if (isQuiet && !plain.current.has(text)) {
        if (!(await sendsAnyway())) return;
        agreed.current = text;
      }
    }
    const go = async (isAgreed: boolean) => {
      const all = JSON.stringify(inputs(isAgreed));
      if (open.isAnother(all) && !(await ask(sendThisToo))) return null;
      const answer = await save(inputs(isAgreed));
      open.went(all, answer.ok ? null : answer.error);
      if (!isAgreed && !answer.ok && mayHaveGone(answer.error)) plain.current.add(text);
      else if (!isAgreed && (answer.ok || saysSo(answer.error))) plain.current.delete(text);
      return answer;
    };
    let answer = await go(agreed.current !== null);
    if (answer && !answer.ok && isQuietHours(answer.error)) {
      if (!(await sendsAnyway())) return;
      agreed.current = text;
      answer = await go(true);
    }
    if (!answer) return;
    if (!answer.ok) {
      const { title, text: what } = troubleOf(answer.error);
      setMessage(refusalOf(answer.error)?.text ?? `Not sent. ${title}. ${what}`);
      return;
    }
    agreed.current = null;
    onSent(answer.data);
    if (answer.data.State === "Failed") {
      setMessage(`Not sent: ${failedBecause(answer.data.ErrorCode)}.`);
      return;
    }
    // Recorded, whatever becomes of it: the list shows it, and so nobody sends it again from here.
    setWords("");
    if (answer.data.State === "Unknown")
      setMessage("The text service didn't answer, so the text may have gone. The list will show what became of it.");
    else tell({ kind: "done", text: "Text sent" });
  };

  /** The template with what it says about the patient, below what was written already. */
  const use = async (TemplateNum: number) => {
    setMessage(null);
    const filled = await fill({ Path: { TemplateNum }, Body: { PatNum } });
    if (!filled.ok) {
      const { title, text } = troubleOf(filled.error);
      setMessage(`The template couldn't be filled in. ${title}. ${text}`);
      return;
    }
    const { Body } = filled.data;
    setWords((before) => (before.trim() ? `${before.trimEnd()}\n${Body}` : Body));
  };

  const to = contact ? `${contact.DisplayName ?? patient.name}, ${phoneText(contact.Phone)}` : patient.name;
  const isOn = !isBlocked && isReady;
  const fields = isBlocked ? (
    <Locked {...blocked} />
  ) : !isReady ? (
    <Loading />
  ) : (
    <>
      {contacts.length > 1 && contact ? (
        <ChoiceField
          label="To"
          value={contact.ContactNum}
          choices={contacts.map((one) => ({
            value: one.ContactNum,
            text: `${one.DisplayName ?? ""}, ${phoneText(one.Phone)}`,
          }))}
          onChange={onContact}
        />
      ) : (
        <p>
          <span className={styles.quiet}>To </span>
          {contact ? to : [to, patient.phone].filter(Boolean).join(", ")}
        </p>
      )}
      <div className={styles.links}>
        {noContacts.needs || noContacts.why ? (
          // Whether there is a contact isn't known without the permission either.
          <>
            <Button kind="link" {...noContacts}>
              Open contact
            </Button>
            <Button kind="link" {...noContacts}>
              Text another person
            </Button>
          </>
        ) : (
          <>
            {contact && <Link to={`/crm?contact=${contact.ContactNum}`}>Open contact</Link>}
            {/* "Another Person" of the window: a text belongs to a contact, and the CRM makes one of a number. */}
            <Link to="/crm?tab=All">Text another person</Link>
          </>
        )}
      </div>
      {stop ? (
        <Bar kind="info">{stop}</Bar>
      ) : (
        <>
          <NoteField
            kind="TxtMsg"
            label="Text"
            rows={4}
            value={words}
            fault={isLong ? `At most ${longest.toLocaleString("en-US")} characters.` : undefined}
            readOnly={isSaving}
            onChange={setWords}
          />
          <p className={styles.quiet}>
            {[
              `${count.toLocaleString("en-US")} ${count === 1 ? "character" : "characters"}`,
              patient.isTextOk && `Text OK: ${patient.isTextOk}`,
            ]
              .filter(Boolean)
              .join(" · ")}
            <br />
            Keep health details out of texts: they are not private.
          </p>
          {about && <p className={styles.quiet}>{about}</p>}
        </>
      )}
      {message && (
        <Bar kind="danger" onClose={() => setMessage(null)}>
          {message}
        </Bar>
      )}
    </>
  );
  const buttons = isOn && !stop && (
    <>
      <Button
        kind="primary"
        busy={isSaving}
        {...(isFilling
          ? { why: "The template is being filled in." }
          : !words.trim() && { why: "Write something first." })}
        onPress={() => void send()}
      >
        {isSaving ? "Sending" : "Send"}
      </Button>
      {templates.length > 0 && (
        <MenuButton
          busy={isFilling}
          {...(isSaving && { why: "The text is being sent." })}
          entries={templates.map(({ TemplateNum, Name }) => ({
            text: Name?.trim() || `Template ${TemplateNum}`,
            onSelect: () => void use(TemplateNum),
          }))}
        >
          Template
        </MenuButton>
      )}
    </>
  );
  return shell({ fields, buttons, isUnsaved: words.trim() !== "" });
}
