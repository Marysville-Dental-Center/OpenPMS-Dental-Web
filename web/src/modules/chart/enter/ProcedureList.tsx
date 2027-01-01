// SPDX-License-Identifier: AGPL-3.0-or-later
// The list of all codes that aren't hidden. Several can be taken at once: they go in like a button of these codes, in one save.
import { useMemo, useState } from "react";
import type { Choice } from "../../../app/picking/names";
import { Button } from "../../../ui/Button";
import { ChoiceField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Panel } from "../../../ui/Panel";
import type { Lists } from "../lists";
import { counted } from "../saves";
import styles from "./Enter.module.css";

type CodeChoice = Choice & { kind: "code" };

const columns: readonly Column<CodeChoice>[] = [
  { id: "code", head: "Code", width: 70, text: ({ code }) => code.ProcCode },
  { id: "description", head: "Description", width: 180, grow: 1, text: ({ code }) => code.Descript },
  { id: "abbreviation", head: "Abbr", width: 80, text: ({ code }) => code.AbbrDesc },
];
const rowKey = ({ num }: CodeChoice) => num;
const everyCategory = 0;

/** Those that have all the words in code, name or short name. */
export function codesWith(codes: readonly CodeChoice[], words: string, category: number): readonly CodeChoice[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean);
  return codes.filter(({ name, code }) => {
    if (category !== everyCategory && code.ProcCat !== category) return false;
    const text = `${code.ProcCode} ${name} ${code.Descript} ${code.AbbrDesc}`.toLowerCase();
    return wanted.every((word) => text.includes(word));
  });
}

export function ProcedureList({
  lists,
  codes,
  onPick,
  onClose,
}: {
  lists: Lists;
  codes: readonly CodeChoice[];
  onPick: (choices: readonly Choice[]) => void;
  onClose: () => void;
}) {
  const [words, setWords] = useState("");
  const [category, setCategory] = useState(everyCategory);
  const [marked, setMarked] = useState<ReadonlySet<Key>>(new Set());
  const rows = useMemo(() => codesWith(codes, words, category), [codes, words, category]);
  // In the order in which they were chosen, also those that the search doesn't show.
  const picked = [...marked].flatMap((num) => codes.find((one) => one.num === num) ?? []);
  return (
    <Panel
      title="Procedure List"
      onClose={onClose}
      isWide
      buttons={
        <Button
          kind="primary"
          onPress={() => onPick(picked)}
          {...(picked.length === 0 && { why: "Mark a code first. With Ctrl or Shift several can be marked." })}
        >
          {picked.length > 1 ? `Enter ${counted(picked.length, "code")}` : "Enter"}
        </Button>
      }
    >
      <TextField label="Search" type="search" value={words} onChange={setWords} />
      <ChoiceField
        label="Category"
        value={category}
        choices={[
          { value: everyCategory, text: "All" },
          ...lists
            .defsOf("ProcCodeCats")
            .filter((one) => !one.IsHidden)
            .map((one) => ({ value: one.DefNum, text: one.ItemName })),
        ]}
        onChange={setCategory}
      />
      <div className={styles.list}>
        <Grid
          label="Procedure Codes"
          rows={rows}
          columns={columns}
          rowKey={rowKey}
          selection="many"
          selected={marked}
          onSelect={setMarked}
          onOpen={(one) => onPick([one])}
          empty="No code has all these words."
          startsCompact
        />
      </div>
      {picked.length > 1 && (
        <div className={styles.chosen}>
          <p>{`Chosen (${picked.length}): ${picked.map(({ code }) => code.ProcCode).join(", ")}`}</p>
          <Button kind="subtle" onPress={() => setMarked(new Set())}>
            Clear
          </Button>
        </div>
      )}
    </Panel>
  );
}
