// SPDX-License-Identifier: AGPL-3.0-or-later
// Language Translation (FormTranslationCat.cs, FormTranslation.cs, FormTranslationEdit.cs): one category at a time, typed in the list.
import { useState } from "react";
import { useAddress } from "../../../app/address";
import { asCsv, keep } from "../../../app/exports";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Empty } from "../../../ui/States";
import { useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import lists from "../lists/Lists.module.css";
import { countText, has } from "../lists/rules";
import { cultures } from "../preferences/languages";
import { RecordPanel } from "../RecordPanel";
import styles from "../Setup.module.css";
import { type Table, useTable } from "../table";
import { useWhole } from "../whole";
import {
  categoriesOf,
  elsewhere,
  type Line,
  linesOf,
  type Translation,
  unusedOf,
  usualCulture,
  type Word,
} from "./words";

const table: Table<"LanguageForeignNum"> = {
  lists: [],
  key: "LanguageForeignNum",
  get: "getLanguageForeign",
  create: "createLanguageForeign",
  update: "updateLanguageForeign",
  remove: "deleteLanguageForeign",
};
const nameOf = (culture: string) => cultures.find(([value]) => value === culture)?.[1] ?? culture;
const canBe = cultures.filter(([value]) => value !== "en-US");

export function Translations() {
  const words = useWhole("listLanguages", {}, { types: ["language.*"] });
  const translations = useWhole("listLanguageForeigns", {}, { types: ["languageforeign.*"] });
  const [address, setAddress] = useAddress();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, remove } = useTable<"LanguageForeignNum", Translation>(table);
  const deleting = useSave("deleteLanguages");
  const said = useSaid();
  const ask = useAsk();
  const [withWindows, setWindows] = useState(false);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const all = words.rows ?? [];
  const done = translations.rows ?? [];
  const culture = address.language ?? usualCulture(done, "es-US");
  const categories = categoriesOf(all, withWindows || categoriesOf(all, false).length === 0);
  const category = categories.includes(address.category ?? "") ? (address.category ?? "") : (categories[0] ?? "");
  const lines = linesOf(all, done, category, culture);
  const shown = lines.filter(
    ({ word, own }) => (!onlyOpen || !own?.Translation) && has([word.English, own?.Translation ?? ""], typed),
  );

  /** Without a word and without a comment there is nothing to keep. */
  const store = async (
    { word, own }: Line,
    change: Partial<Pick<Translation, "Translation" | "Comments">>,
  ): Promise<string | null> => {
    const next = { Translation: own?.Translation ?? "", Comments: own?.Comments ?? "", ...change };
    const isBlank = !next.Translation.trim() && !next.Comments.trim();
    if (own && isBlank) {
      const text = `"${word.English}" then has no translation in ${nameOf(culture)}.`;
      const isSure = await ask({
        title: "Delete this translation? It is blank.",
        text,
        yes: "Delete",
        isCareful: true,
      });
      if (!isSure) return "It isn't deleted.";
    }
    const fault = isBlank
      ? own
        ? await remove(own)
        : null
      : await save(own, own ? change : { ClassType: word.ClassType, English: word.English, Culture: culture, ...next });
    translations.refetch();
    return fault;
  };
  const erase = async (some: readonly Word[], text: string) => {
    if (!(await ask({ title: "Delete these words?", text, yes: "Delete", isCareful: true }))) return;
    for (let at = 0; at < some.length; at += 500) {
      const Items = some.slice(at, at + 500).map(({ ClassType, English }) => ({ ClassType, English }));
      if (!said(await deleting.save({ Body: { Items } }))) break;
    }
    words.refetch();
  };
  const unused = unusedOf(all, done, category, culture);
  const eraseUnused = () => {
    const { count, cultures: others } = elsewhere(unused, done);
    const text = `${countText(unused.length, "word")} of ${category} without a translation into ${nameOf(culture)} or the same language of another country.`;
    const more = ` ${count} of them ${count === 1 ? "has a translation" : "have translations"} into another language: ${others.map(nameOf).join(", ")}. Those translations are kept, but then show in no list.`;
    void erase(unused, count > 0 ? text + more : text);
  };
  const edit = (line: Line) =>
    void open(
      <RecordPanel
        key={line.word.LanguageNum}
        title={line.own ? "Edit Translation" : "Add Translation"}
        about={`${nameOf(culture)}${line.other ? `. In ${nameOf(line.other.Culture)}: ${line.other.Translation}` : ""}`}
        first={{
          English: line.word.English,
          Translation: line.own?.Translation ?? "",
          Comments: line.own?.Comments ?? "",
        }}
        readOnly={readOnly}
        fields={() => [
          { kind: "note", name: "English", label: "English", readOnly: true, rows: 3 },
          { kind: "note", name: "Translation", label: "Translation", rows: 3 },
          { kind: "note", name: "Comments", label: "Comments", hint: "For others who translate.", rows: 3 },
        ]}
        faultOf={() => null}
        onSave={({ Translation, Comments }) => store(line, { Translation, Comments })}
        onClose={close}
      />,
    );
  const exportAll = () =>
    keep(
      `Translations ${culture}.csv`,
      asCsv([
        {
          title: nameOf(culture),
          columns: [
            { id: "category", width: 120, head: "Category", text: (one: Translation) => one.ClassType },
            { id: "english", width: 300, head: "English", text: (one: Translation) => one.English },
            { id: "translation", width: 300, head: "Translation", text: (one: Translation) => one.Translation },
            { id: "comments", width: 200, head: "Comments", text: (one: Translation) => one.Comments },
          ],
          lines: done.filter(({ Culture }) => Culture === culture),
        },
      ]),
      "text/csv",
    );
  return (
    <ListPage
      title="Language Translation"
      where="Setup"
      about="The web app itself is in English. Words of papers and messages are shown in English where nothing stands beside them."
      isReady={words.rows !== undefined && translations.rows !== undefined}
      error={words.error ?? translations.error}
      onRetry={() => {
        words.refetch();
        translations.refetch();
      }}
      actions={
        <>
          <Button
            {...(done.every(({ Culture }) => Culture !== culture) && { why: "Nothing is translated into it yet." })}
            onPress={exportAll}
          >
            Export All
          </Button>
          <Button
            {...allowed}
            {...(!readOnly && unused.length === 0 && { why: "All unused rows have already been deleted." })}
            onPress={eraseUnused}
          >
            Delete Unused
          </Button>
        </>
      }
    >
      <div className={lists.sieve}>
        <PickField
          label="Language"
          value={culture}
          choices={canBe.map(([value, text]) => ({ value, text }))}
          onChange={(language) => language && setAddress({ language })}
        />
        <ChoiceField
          label="Category"
          value={category}
          choices={categories.map((value) => ({ value, text: value }))}
          onChange={(next) => setAddress({ category: next })}
        />
        <TextField label="Search" type="search" letters={18} value={typed} onChange={setTyped} />
        <CheckField label="Not translated only" checked={onlyOpen} onChange={setOnlyOpen} />
        <CheckField label="Words of the Windows app's windows" checked={withWindows} onChange={setWindows} />
      </div>
      {all.length === 0 ? (
        <Empty title="There are no words yet">
          <p>The Windows app adds them, as it shows them on a computer that isn't set to English (United States).</p>
        </Empty>
      ) : (
        <EditList<Line>
          label="Words"
          rows={shown}
          rowKey={({ word }) => word.LanguageNum}
          nameOf={({ word }) => word.English}
          onOpen={edit}
          columns={[
            { id: "english", head: "English", width: "35%", kind: "show", show: ({ word }) => word.English },
            {
              id: "translation",
              head: nameOf(culture),
              kind: "text",
              maxLength: 5000,
              mayEdit: () => !readOnly,
              text: ({ own }) => own?.Translation ?? "",
              onSave: (line, Translation) => store(line, { Translation }),
            },
            {
              id: "other",
              head: "Another country",
              kind: "show",
              isExtra: "wide",
              show: ({ other }) => other?.Translation,
            },
            { id: "comments", head: "Comments", kind: "show", isExtra: true, show: ({ own }) => own?.Comments },
          ]}
          menu={(line) => [
            { text: readOnly ? "Open" : "Edit", onSelect: () => edit(line) },
            {
              text: "Delete",
              isDanger: true,
              ...allowed,
              onSelect: () => void erase([line.word], `"${line.word.English}" leaves the list. Its translations stay.`),
            },
          ]}
        />
      )}
      {all.length > 0 && shown.length === 0 && <p className={styles.quiet}>None of them fits.</p>}
    </ListPage>
  );
}
