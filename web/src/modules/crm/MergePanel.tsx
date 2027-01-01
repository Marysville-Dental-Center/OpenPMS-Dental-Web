// SPDX-License-Identifier: AGPL-3.0-or-later
// Another contact that is the same person goes into this one.
import { type KeyboardEvent, useState } from "react";
import { useApi } from "../../app/data";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { TextField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import styles from "./Contact.module.css";
import { searchFault } from "./contact-lists";
import { Trouble, wordsFor } from "./parts";
import { ofInbox } from "./use";
import { type Contact, contactName, phoneText, stageText } from "./words";

export function MergePanel({
  into,
  etag,
  onDone,
  onClose,
}: {
  into: Contact;
  etag: string | null;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [fault, setFault] = useState<string>();
  const [trouble, setTrouble] = useState<string>();
  const answer = useApi(
    "searchCommContacts",
    { Body: { Q: search, Sort: "Name" } },
    { isOn: search !== "", old: ofInbox, keepsLast: true },
  );
  const { save, isSaving } = useSave("mergeCommContacts");
  const ask = useAsk();
  const find = () => {
    const wrong = text.trim() ? searchFault(text) : "Enter a name, or at least three digits of a number.";
    setFault(wrong);
    if (!wrong) setSearch(text.trim());
  };
  const merge = async (from: Contact) => {
    const isSure = await ask({
      title: "Merge these contacts?",
      text: `${contactName(from)} (${phoneText(from.Phone)}) goes into ${contactName(into)}. The other contact is removed; its history moves here.`,
      yes: "Merge",
    });
    if (!isSure) return;
    const saved = await save(
      { Path: { ContactNum: into.ContactNum }, Body: { FromContactNum: from.ContactNum } },
      { etag },
    );
    if (saved.ok) await onDone();
    else setTrouble(wordsFor(saved.error));
  };
  const found = answer.data?.data.Items.filter((one) => one.ContactNum !== into.ContactNum && !one.IsNoCallerId);
  return (
    <Panel title="Merge a contact into this one" onClose={onClose} buttons={<Button onPress={onClose}>Cancel</Button>}>
      <div className={styles.box}>
        {trouble && <Bar kind="danger">{trouble}</Bar>}
        <p>
          {`Find the contact to merge into ${contactName(into)}. Its calls, texts, notes and inbox items move here, and its number is kept as another number of this contact.`}
        </p>
        <TextField
          label="Name or number"
          value={text}
          maxLength={100}
          onChange={setText}
          fault={fault}
          onKeyDown={(event: KeyboardEvent) => event.key === "Enter" && find()}
        />
        <div className={styles.buttons}>
          <Button onPress={find}>Search</Button>
        </div>
        {search === "" ? null : answer.error && !found ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : !found ? (
          <Loading>Searching</Loading>
        ) : found.length === 0 ? (
          <p>No contacts match.</p>
        ) : (
          <ul className={styles.lines} aria-label="Contacts found">
            {found.map((one) => (
              <li key={one.ContactNum} className={styles.found}>
                <div className={styles.what}>
                  <strong>{contactName(one)}</strong>
                  <span className={styles.quiet}>{`${phoneText(one.Phone)} \u00b7 ${stageText(one.Stage)}`}</span>
                </div>
                <Button busy={isSaving} onPress={() => void merge(one)}>
                  Merge
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
