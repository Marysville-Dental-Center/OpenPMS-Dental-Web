// SPDX-License-Identifier: AGPL-3.0-or-later
// Which language of a layout one works on, a further one, and what one still has to do in it.
import { prefOf, useLists } from "../../../../app/lists";
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { useAsk } from "../../../../ui/Dialog";
import { ChoiceField } from "../../../../ui/Field";
import { MenuButton } from "../../../../ui/Menu";
import { languageName, languagesIn } from "../../preferences/languages";
import type { Draft } from "./draft";
import styles from "./Editor.module.css";
import { fieldName } from "./rules";
import { compared, fieldsIn } from "./translated";
import type { DeskWork } from "./useDesk";

/** What a patient chooses who doesn't want to say it. */
const declined = "Declined to Specify";

export function LanguageChoice({
  work,
  draft,
  language,
  languages,
  readOnly,
  onLanguage,
}: {
  work: DeskWork;
  draft: Draft;
  language: string;
  /** Those of the layout, without the usual one. */
  languages: readonly string[];
  readOnly: boolean;
  onLanguage: (language: string) => void;
}) {
  const ask = useAsk();
  const spoken = languagesIn(prefOf(useLists("Prefs").lists?.Prefs ?? [], "LanguagesUsedByPatients"));
  const shown = language && !languages.includes(language) ? [...languages, language] : languages;
  const others = spoken.filter((one) => one !== declined && !shown.includes(one));
  const remove = async () => {
    const some = fieldsIn(draft, language);
    const name = languageName(language);
    const what = some.length === 1 ? "its 1 field" : `its ${some.length} fields`;
    const text = `The layout is then no longer in ${name}: ${what} are taken away. Undo brings them back, as long as this page is open.`;
    if (!(await ask({ title: `Take ${name} away?`, text, yes: "Take it away", isDanger: true }))) return;
    work.removeKeys(some.map(({ key }) => key));
    onLanguage("");
  };
  return (
    <div className={styles.tools}>
      {shown.length > 0 && (
        <ChoiceField
          label="Language"
          value={language}
          choices={[{ value: "", text: "Default" }, ...shown.map((value) => ({ value, text: languageName(value) }))]}
          onChange={onLanguage}
        />
      )}
      <MenuButton
        entries={[
          ...(others.length > 0
            ? others.map((one) => ({
                text: `Add ${languageName(one)}`,
                onSelect: () => {
                  work.addLanguage(one);
                  onLanguage(one);
                },
              }))
            : [
                {
                  text: "Add a language",
                  why:
                    spoken.length === 0
                      ? "No languages of patients are set up in the preferences."
                      : "The layout has all languages that are set up for patients in the preferences.",
                  onSelect: () => {},
                },
              ]),
          ...(language
            ? ([
                "line",
                { text: `Take ${languageName(language)} away`, isDanger: true, onSelect: () => void remove() },
              ] as const)
            : []),
        ]}
        {...(readOnly && { needs: "Setup" })}
      >
        Languages
      </MenuButton>
    </div>
  );
}

const few = 5;
const named = (names: readonly string[]): string =>
  names.length > few ? `${names.slice(0, few).join(", ")} and ${names.length - few} more` : names.join(", ");

/** In another language than the usual one: what is still to be translated, and what it lacks. */
export function LanguageCard({
  work,
  draft,
  language,
  readOnly,
}: {
  work: DeskWork;
  draft: Draft;
  language: string;
  readOnly: boolean;
}) {
  if (!language) return null;
  const { untranslated, missing } = compared(draft, language);
  const name = languageName(language);
  return (
    <Card title={name} icon="text">
      <p className={styles.quiet}>
        {`What is changed here is changed in ${name} only. What is changed in the usual language goes along here for each field that is still the same.`}
      </p>
      {untranslated.length === 0 && missing.length === 0 && <p>All texts are others than in the usual language.</p>}
      {untranslated.length > 0 && (
        <>
          <p>
            {untranslated.length === 1
              ? "1 text still stands there as in the usual language:"
              : `${untranslated.length} texts still stand there as in the usual language:`}
          </p>
          <ul className={styles.faults}>
            {untranslated.slice(0, few).map(({ key, field }) => (
              <li key={key}>
                <Button kind="link" onPress={() => work.choose(new Set([key]))}>
                  {fieldName(field)}
                </Button>
              </li>
            ))}
            {untranslated.length > few && <li className={styles.quiet}>{`And ${untranslated.length - few} more.`}</li>}
          </ul>
        </>
      )}
      {missing.length > 0 && (
        <>
          <p>{`Only in the usual language: ${named(missing.map(({ field }) => fieldName(field)))}.`}</p>
          <Button {...(readOnly && { needs: "Setup" })} onPress={() => work.addHere(missing.map(({ field }) => field))}>
            {missing.length === 1 ? "Copy it here" : `Copy these ${missing.length} here`}
          </Button>
        </>
      )}
    </Card>
  );
}
