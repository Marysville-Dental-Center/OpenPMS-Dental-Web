// SPDX-License-Identifier: AGPL-3.0-or-later
// The pages of settings for reminders, and the messages of recall in the other languages of patients.
import { useState } from "react";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { useSave } from "../../../app/saving";
import { Card } from "../../../ui/Card";
import { ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { groupsShown } from "../preferences/edit";
import { languageName, languagesIn } from "../preferences/languages";
import type { Page, Row } from "../preferences/rows";
import { Changed, Groups } from "../preferences/Settings";
import { usePreferences } from "../preferences/usePreferences";
import styles from "../Setup.module.css";
import { confirmationPage, reactivationPage, recallPage, translated } from "./pages";

function Reminders({ page }: { page: Page }) {
  const settings = usePreferences("Setup");
  if (!settings.lists) return settings.error ? <p role="alert">{faultText(settings.error)}</p> : <Loading />;
  return (
    <>
      <div>
        <h2>{page.title}</h2>
        <p className={styles.quiet}>{`Setup > Appointments > ${page.title}`}</p>
        {settings.isLocked && <p className={styles.quiet}>You may look at it only.</p>}
      </div>
      <Groups groups={groupsShown(page, settings.see)} settings={settings} />
      {page === recallPage && <Translations readOnly={settings.isLocked} />}
      <Changed settings={settings} />
    </>
  );
}
export const Recall = () => <Reminders page={recallPage} />;
export const Confirmations = () => <Reminders page={confirmationPage} />;
export const Reactivation = () => <Reminders page={reactivationPage} />;

/** Those of patients, without the practice's own and the word for "none". */
export function othersOf(prefs: Lists<"Prefs">["Prefs"]): readonly string[] {
  const region = prefOf(prefs, "LanguageAndRegion") || "en-US";
  const own = new Intl.DisplayNames(["en"], { type: "language" }).of(region.split("-")[0] ?? "en") ?? "";
  const none = prefOf(prefs, "LanguagesIndicateNone").trim().toLowerCase();
  return languagesIn(prefOf(prefs, "LanguagesUsedByPatients"))
    .map((one) => one.trim())
    .filter((one) => one && one.toLowerCase() !== none && !languageName(one).startsWith(own));
}

/** Each is saved when one leaves it. */
function Translations({ readOnly }: { readOnly: boolean }) {
  const { lists } = useLists("Prefs", "LanguagePats");
  const [chosen, setChosen] = useState("");
  const others = lists ? othersOf(lists.Prefs) : [];
  if (!lists || others.length === 0) return null;
  const language = others.includes(chosen) ? chosen : (others[0] ?? "");
  return (
    <Card title="Messages in other languages">
      <p className={styles.quiet}>For patients who speak it. Each is saved when you leave its field.</p>
      <div>
        <ChoiceField
          label="Language"
          value={language}
          choices={others.map((value) => ({ value, text: languageName(value) }))}
          onChange={setChosen}
        />
      </div>
      {translated.map((row) => (
        <Translation
          key={`${language} ${row.name}`}
          row={row}
          language={language}
          readOnly={readOnly}
          stored={
            lists.LanguagePats.find((one) => one.PrefName === row.name && one.Language === language)?.Translation ?? ""
          }
        />
      ))}
    </Card>
  );
}

function Translation({
  row,
  language,
  stored,
  readOnly,
}: {
  row: Row;
  language: string;
  stored: string;
  readOnly: boolean;
}) {
  const [text, setText] = useState(stored);
  const [given, setGiven] = useState(stored);
  if (stored !== given) {
    setGiven(stored);
    setText(stored);
  }
  const { save } = useSave("setLanguagePat");
  const again = useListsAgain();
  const said = useSaid();
  const isSubject = row.kind === "text" && row.lines === 1;
  const fault = isSubject && text.length > 200 ? "Email subjects cannot be longer than 200 characters." : null;
  const store = async () => {
    if (text === stored || fault || readOnly) return;
    const saved = await save({ Body: { PrefName: row.name, Language: language, Translation: text } });
    if (said(saved, `${languageName(language)}: saved.`)) again("LanguagePats");
  };
  const common = { label: row.text, hint: row.hint, fault, value: text, readOnly, onChange: setText };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: what is typed counts when one leaves the field, whichever of the two it is
    <div onBlur={() => void store()}>{isSubject ? <TextField {...common} /> : <NoteField {...common} rows={3} />}</div>
  );
}
