// SPDX-License-Identifier: AGPL-3.0-or-later
// Definitions (FormDefinitions.cs): the lists of words at the left, the words of one at the right, changed in their place.
import { useMemo, useState } from "react";
import { ask } from "../../../api/client";
import type { PageProps } from "../../../app/built";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Empty, Failed, Loading } from "../../../ui/States";
import { faultText, useConfirming, useListsAgain, useSaid, versionFor, versionShown } from "../asking";
import { type Category, categories } from "../categories";
import { fromField, toField } from "../colors";
import { DefinitionPanel } from "../DefinitionPanel";
import { addressOf, categoryAt, choicesOf, type Def, flagWords, hideFault, questions, rowsOf } from "../definitions";
import { ColorCell, type EditColumn, EditList } from "../EditList";
import styles from "../Setup.module.css";
import { Back, Entries, SetupFrame } from "../SetupFrame";

export default function Definitions({ page }: PageProps) {
  const category = page === undefined ? categories[0] : categoryAt(page);
  const side = (
    <nav aria-label="Definitions" className={styles.side}>
      <Back />
      <h2>Select Category</h2>
      <Entries
        entries={categories.map((one) => ({ name: one.name, address: addressOf(one) }))}
        now={category && addressOf(category)}
      />
    </nav>
  );
  return (
    <SetupFrame side={side}>
      {category ? <One key={category.category} category={category} /> : <Empty title="There is no such category" />}
    </SetupFrame>
  );
}

const words: Partial<Record<Def["Category"], string>> = { TxPriorities: "Internal Priority" };

function valueWords(row: Def, { category, kind }: Category, rows: readonly Def[], at: number): string {
  if (kind === "choice")
    return (
      (row.ItemValue &&
        choicesOf(category, row.ItemValue).find(({ value }) => value.toLowerCase() === row.ItemValue.toLowerCase())
          ?.text) ||
      ""
    );
  if (kind === "flags") return flagWords(category, row.ItemValue);
  if (kind === "parent") return rows.find(({ DefNum }) => DefNum === Number(row.ItemValue))?.ItemName ?? "";
  return kind === "order" ? String(at) : row.ItemValue;
}

function One({ category }: { category: Category }) {
  const { lists, error, refetch } = useLists("Defs");
  const { missing } = useRights();
  const { open, close, panel } = useSidePanel();
  const [now, setNow] = useState<number | null>(null);
  const update = useSave("updateDefinition");
  const erase = useSave("deleteDefinition");
  const order = useSave("setDefinitionOrder");
  const again = useListsAgain();
  const confirming = useConfirming();
  const said = useSaid();
  const sure = useAsk();
  const tell = useTell();
  const rows = useMemo(() => rowsOf(lists?.Defs ?? [], category.category), [lists, category]);
  const trouble = error && !lists ? troubleOf(error) : null;
  const allowed = missing("DefEdit");
  const why = allowed.needs || allowed.why ? "You need the permission to edit definitions." : undefined;

  /** One field of a row at once. What is wrong with it is given back, for the field. */
  const change = async (row: Def, Body: Partial<Pick<Def, "ItemName" | "ItemValue" | "ItemColor" | "IsHidden">>) => {
    const Path = { DefNum: row.DefNum };
    const version = await versionFor(() => ask("getDefinition", { Path }), row, Body);
    if (version.fault) {
      again("Defs");
      return version.fault;
    }
    const saved = await confirming(
      (Confirm) =>
        update.save(
          { Path, Body, ...(Confirm.length > 0 && { Query: { Confirm: Confirm as "definition_in_use"[] } }) },
          { etag: version.etag },
        ),
      questions,
    );
    if (!saved) return null;
    if (!saved.ok) return faultText(saved.error);
    again("Defs", ...(Body.IsHidden === undefined ? [] : (["Prefs"] as const)));
    return null;
  };
  const count = async (row: Def, Body: Parameters<typeof change>[1]) => {
    const fault = await change(row, Body);
    if (fault) tell({ kind: "danger", text: fault });
  };
  const edit = (row: Def | undefined) =>
    void open(<DefinitionPanel category={category} row={row} rows={rows} onClose={close} />).then(
      (isOpen) => isOpen && setNow(row?.DefNum ?? null),
    );
  const remove = async (row: Def) => {
    const isSure = await sure({
      title: `Delete ${row.ItemName}?`,
      text: "It can't be undone.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    const Path = { DefNum: row.DefNum };
    const read = await versionShown(() => ask("getDefinition", { Path }), row);
    if (read.fault) {
      said(read.fault);
      return again("Defs");
    }
    const saved = await confirming(
      (Confirm) =>
        erase.save(
          { Path, ...(Confirm.length > 0 && { Query: { Confirm: Confirm as "auto_notes_uncategorized"[] } }) },
          { etag: read.etag },
        ),
      questions,
    );
    if (said(saved, `${row.ItemName} is deleted.`)) again("Defs");
  };
  const setOrder = async (DefNums: readonly number[], LogEach = false) => {
    const Body = { Category: category.category, DefNums: [...DefNums], ...(LogEach && { LogEach }) };
    const gone = lists?.Defs.filter((one) => one.Category === category.category && !DefNums.includes(one.DefNum)) ?? [];
    said(await order.save({ Body: { ...Body, DefNums: [...DefNums, ...gone.map(({ DefNum }) => DefNum)] } }));
    again("Defs");
  };
  const alphabetize = async () => {
    const text = "Alphabetizing does not have an 'undo' button. Continue?";
    if (!(await sure({ title: "Alphabetize?", text, yes: "Alphabetize", isCareful: true }))) return;
    const sorted = [...rows].sort((one, other) => one.ItemName.localeCompare(other.ItemName, "en-US"));
    await setOrder(
      sorted.map(({ DefNum }) => DefNum),
      true,
    );
  };

  const columns: readonly EditColumn<Def>[] = [
    {
      id: "name",
      head: "Name",
      kind: "text",
      text: (row) => row.ItemName,
      mayEdit: () => !category.isFixed && !why,
      onSave: async (row, ItemName) => (ItemName.trim() ? change(row, { ItemName }) : "Name required."),
    },
    ...(category.value
      ? [
          {
            id: "value",
            head: words[category.category] ?? category.value,
            kind: "show" as const,
            isExtra: true,
            show: (row: Def) => valueWords(row, category, rows, rows.indexOf(row)),
          },
        ]
      : []),
    ...(category.hasColor
      ? [
          {
            id: "color",
            head: "Color",
            width: "5rem",
            kind: "show" as const,
            show: (row: Def) =>
              why ? (
                <span className={styles.color} style={{ backgroundColor: toField(row.ItemColor) }} />
              ) : (
                <ColorCell
                  name={`Color of ${row.ItemName}`}
                  color={toField(row.ItemColor)}
                  onChange={(color) => void count(row, { ItemColor: fromField(color) })}
                />
              ),
          },
        ]
      : []),
    ...(category.isNeverHidden || category.isFixed
      ? []
      : [
          {
            id: "hidden",
            head: "Hidden",
            width: "5rem",
            kind: "switch" as const,
            isOn: (row: Def) => row.IsHidden,
            why: (row: Def) => why ?? (row.IsHidden ? undefined : (hideFault(row, rows, category) ?? undefined)),
            onChange: (row: Def, IsHidden: boolean) => void count(row, { IsHidden }),
          },
        ]),
  ];
  if (!lists)
    return trouble ? (
      <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
        <p>{trouble.text}</p>
      </Failed>
    ) : (
      <Loading />
    );
  return (
    <Card
      title={category.name}
      icon="tasks"
      actions={
        !category.isFixed && (
          <>
            <Button {...allowed} onPress={() => void alphabetize()}>
              Alphabetize
            </Button>
            <Button kind="primary" icon="add" {...allowed} onPress={() => edit(undefined)}>
              Add
            </Button>
          </>
        )
      }
    >
      <p className={styles.quiet}>Setup &gt; Definitions</p>
      {category.help && <p className={styles.quiet}>{category.help}</p>}
      {rows.length === 0 ? (
        <Empty title="Nothing is in this list yet" />
      ) : (
        <EditList
          label={category.name}
          rows={rows}
          columns={columns}
          rowKey={(row) => row.DefNum}
          nameOf={(row) => row.ItemName}
          now={panel ? now : null}
          isQuiet={(row) => row.IsHidden}
          onOrder={category.isFixed || why ? undefined : (keys) => void setOrder(keys)}
          menu={(row) => [
            { text: "Edit", icon: "edit", ...allowed, onSelect: () => edit(row) },
            ...(category.mayHaveNoColor && row.ItemColor !== 0
              ? [{ text: "No color", ...allowed, onSelect: () => void count(row, { ItemColor: 0 }) }]
              : []),
            ...(category.mayDelete
              ? [
                  {
                    text: "Delete",
                    icon: "remove" as const,
                    isDanger: true,
                    ...allowed,
                    onSelect: () => void remove(row),
                  },
                ]
              : []),
          ]}
        />
      )}
    </Card>
  );
}
