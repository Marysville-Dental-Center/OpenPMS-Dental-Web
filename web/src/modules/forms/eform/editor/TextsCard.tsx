// SPDX-License-Identifier: AGPL-3.0-or-later
// The texts of the form in another language, each beside the usual one, and what lacks.
import { Button } from "../../../../ui/Button";
import { Card } from "../../../../ui/Card";
import { NoteField, TextField } from "../../../../ui/Field";
import type { Item } from "./draft";
import styles from "./Editor.module.css";
import type { Kinds } from "./kinds";
import { LabelText } from "./LabelCard";
import { languageName, textIn } from "./layout";
import { countIn, filledUp, isTranslated, textsOf, withTexts } from "./texts";
import type { LayoutWork } from "./useLayout";

export function TextsCard({
  work,
  chosen,
  language,
  kinds,
  readOnly,
  onGo,
}: {
  work: LayoutWork;
  chosen: readonly Item[];
  language: string;
  kinds: Kinds;
  readOnly: boolean;
  onGo: (key: string) => void;
}) {
  const { draft, change } = work;
  const { items } = draft;
  const name = languageName(language);
  const { all, missing, same } = countIn(items, language);
  const item = chosen.length === 1 ? chosen[0] : undefined;
  const put = (to: (field: Item["field"]) => Item["field"], typing?: string) =>
    change(
      (was) => ({
        ...was,
        items: was.items.map((one) => (one.key === item?.key ? { ...one, field: to(one.field) } : one)),
      }),
      typing ? { typing } : {},
    );
  const isLabel = item?.field.FieldType === "Label";
  const pairs = item ? textsOf(item.field, language) : [];
  const at = items.findIndex(({ key }) => key === item?.key);
  /** From here on, and then from the beginning. */
  const next = (keys: readonly string[]) =>
    items.slice(at + 1).find(({ key }) => keys.includes(key))?.key ?? keys.find((key) => key !== item?.key);
  const nextMissing = next(missing);
  const fillUp = () => {
    if (item && filledUp(item.field, language) !== item.field)
      put((field) => filledUp(field, language), `text ${item.key}`);
  };
  return (
    <Card title={`Texts in ${name}`} icon="letter">
      <p role="status" className={styles.quiet}>
        {missing.length === 0
          ? `All ${all} fields have their texts.`
          : `${missing.length} of ${all} are missing. A patient reads the usual words there.`}
        {same.length > 0 &&
          ` ${same.length === 1 ? "1 has" : `${same.length} have`} the usual words, as they stand in both.`}
      </p>
      {nextMissing && <Button onPress={() => onGo(nextMissing)}>Next one that is missing</Button>}
      {item?.field.FieldType === "Label" ? (
        <LabelText
          key={`${item.key} ${language}`}
          label={`Words in ${name}`}
          // It begins with the usual words, and is stored once something of it is changed.
          value={textIn(item.field, language) || (item.field.ValueLabel ?? "")}
          work={work}
          kinds={kinds}
          readOnly={readOnly}
          onChange={(text, isTyping) =>
            put((field) => withTexts(field, language, [text]), isTyping ? `text ${item.key}` : undefined)
          }
        />
      ) : item && pairs.length > 0 ? (
        pairs.map(({ name: part, usual, text }, index) => {
          if (usual.trim() === "") return null;
          const shared = {
            label: `${part} in ${name}`,
            hint: `Usual: ${usual}`,
            value: text,
            readOnly,
            onChange: (value: string) =>
              put(
                (field) =>
                  withTexts(
                    field,
                    language,
                    textsOf(field, language).map((one, other) => (other === index ? value : one.text)),
                  ),
                `text ${item.key}`,
              ),
          };
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: it only hears that the text was left
            <div key={part} onBlur={fillUp}>
              {usual.length > 60 ? <NoteField kind={null} {...shared} rows={3} /> : <TextField {...shared} />}
            </div>
          );
        })
      ) : (
        item && (
          <p className={styles.quiet}>
            {isTranslated(item.field) ? "It has no words." : "Nothing of it is said in words."}
          </p>
        )
      )}
      {item &&
        (pairs.some(({ text }) => text !== "") || Boolean(isLabel && textIn(item.field, language))) &&
        !readOnly && (
          <Button
            kind="subtle"
            onPress={() => put((field) => withTexts(field, language, isLabel ? [""] : pairs.map(() => "")))}
          >{`Take its ${name} texts away`}</Button>
        )}
      {!item && <p className={styles.quiet}>Choose a field: its texts stand here beside each other.</p>}
    </Card>
  );
}
