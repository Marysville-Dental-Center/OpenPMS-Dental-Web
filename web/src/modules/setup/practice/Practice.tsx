// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup > Practice (FormPractice.cs). The bank's number isn't among the lists, which everybody has, so it is read and saved by itself.

import { useApi } from "../../../app/data";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { NoteField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText, useSaid } from "../asking";
import { useTyping } from "../draft";
import { groupsShown } from "../preferences/edit";
import { Changed, Groups } from "../preferences/Settings";
import { usePreferences } from "../preferences/usePreferences";
import styles from "../Setup.module.css";
import { practicePage } from "./page";

export function Practice() {
  const settings = usePreferences("Setup");
  if (!settings.lists) return settings.error ? <p role="alert">{faultText(settings.error)}</p> : <Loading />;
  return (
    <>
      <div>
        <h2>Edit Practice Info</h2>
        <p className={styles.quiet}>Setup &gt; Practice</p>
        {settings.isLocked && <p className={styles.quiet}>You may look at it only.</p>}
      </div>
      <Groups groups={groupsShown(practicePage, settings.see)} settings={settings} />
      <Bank isLocked={settings.isLocked} />
      <Changed settings={settings} />
    </>
  );
}

const name = "PracticeBankNumber";

function Bank({ isLocked }: { isLocked: boolean }) {
  const { data, error, refetch } = useApi(
    "listPreferences",
    { Query: { PrefName: name } },
    { old: { types: ["preference.*"] } },
  );
  const stored = data ? (data.data.Items[0]?.ValueString ?? "") : null;
  const { mine, isChanged, set, newest, reset } = useTyping({ text: stored ?? "" });
  const { text } = mine;
  const { save, isSaving } = useSave("savePreferences");
  const said = useSaid();
  useUnsaved(isChanged);
  const store = async () => {
    const { fault } = newest();
    if (fault) return void said(fault);
    const saved = await save({ Body: { Items: [{ PrefName: name, ValueString: text, ValueOld: stored }] } });
    await refetch();
    if (said(saved, "The bank's number is saved.")) reset();
  };
  return (
    <Card title="Bank">
      {stored === null ? (
        // Who may not see it isn't told a blank one.
        <p className={styles.quiet}>{error ? faultText(error) : "Reading it"}</p>
      ) : (
        <>
          <NoteField
            kind={null}
            label="Bank Deposit Acct Number and Info"
            rows={3}
            value={text}
            readOnly={isLocked}
            onChange={(next) => set({ text: next })}
          />
          {isChanged && (
            <div className={styles.line}>
              <Button kind="primary" busy={isSaving} onPress={() => void store()}>
                Save the bank
              </Button>
              <Button onPress={reset}>Discard</Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
