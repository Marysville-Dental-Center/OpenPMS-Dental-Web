// SPDX-License-Identifier: AGPL-3.0-or-later
// The columns of one list (FormDisplayFields.cs, FormDisplayFieldEdit.cs): dragged into their order, changed where they stand, saved together.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { Loading, Nothing } from "../../../ui/States";
import { faultText, useListsAgain } from "../asking";
import { EditList } from "../EditList";
import setup from "../Setup.module.css";
import styles from "./DisplayFields.module.css";
import {
  allColumns,
  type Category,
  type Column,
  columnsFault,
  headOf,
  isNeeded,
  isUsual,
  shownColumns,
  type Uses,
  usualColumns,
  widthFault,
  without,
} from "./rules";

function usesOf({ Prefs, Programs, ProgramProperties }: Lists<"Prefs" | "Programs" | "ProgramProperties">): Uses {
  const ecw = Programs.find(({ ProgName, Enabled }) => ProgName === "eClinicalWorks" && Enabled);
  const mode = ProgramProperties.find(
    (one) => one.ProgramNum === ecw?.ProgramNum && one.PropertyDesc === "eClinicalWorksMode",
  )?.PropertyValue;
  return {
    clinics: prefOf(Prefs, "EasyNoClinics") === "0",
    hospitals: !isPrefOn(Prefs, "EasyHideHospitals"),
    ehr: isPrefOn(Prefs, "ShowFeatureEhr"),
    medical: isPrefOn(Prefs, "PracticeIsMedicalOnly"),
    // 1 is standalone: then it is as without the program.
    ecw: ecw !== undefined && mode !== "1",
  };
}

export function Columns({ category, title }: { category: Category; title: string }) {
  const { lists, error } = useLists("Prefs", "Programs", "ProgramProperties", "PatFieldDefs");
  const answer = useApi("getDisplayFieldsOfCategory", { Path: { Category: category } });
  const [round, setRound] = useState(0);
  const trouble = error ?? answer.error;
  if (trouble) return <p role="alert">{faultText(trouble)}</p>;
  if (!lists || !answer.data) return <Loading />;
  const uses = usesOf(lists);
  const fields = lists.PatFieldDefs.filter(({ IsHidden }) => !IsHidden)
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map(({ FieldName }) => FieldName);
  return (
    <Editor
      // Anew after a save. What somebody else saves meanwhile comes as a refusal, and not under one's hands.
      key={round}
      {...{ category, title, uses }}
      all={allColumns(category, uses, fields)}
      stored={shownColumns(category, answer.data.data.Items ?? [], uses)}
      etag={answer.data.etag}
      onSaved={() => void answer.refetch().then(() => setRound(round + 1))}
    />
  );
}

interface Row extends Column {
  key: number;
}

function Editor({
  category,
  title,
  uses,
  all,
  stored,
  etag: firstEtag,
  onSaved,
}: {
  category: Category;
  title: string;
  uses: Uses;
  all: readonly Column[];
  stored: readonly Column[];
  etag: string | null;
  onSaved: () => void;
}) {
  const [start] = useState<readonly Row[]>(() => stored.map((one, key) => ({ ...one, key })));
  const [etag] = useState(firstEtag);
  const [rows, setRows] = useState(start);
  const [next, setNext] = useState(1000);
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("setDisplayFields");
  const { missing, may } = useRights();
  const again = useListsAgain();
  const allowed = missing("Setup");
  const readOnly = !may("Setup");
  const isChanged = JSON.stringify(rows) !== JSON.stringify(start);
  useUnsaved(isChanged);
  const isPatField = (row: Row) => row.InternalName === "";
  const put = (now: readonly Row[]) => {
    setRows(now);
    setFault(null);
  };
  const change = (row: Row, more: Partial<Column>) => {
    put(rows.map((one) => (one.key === row.key ? { ...one, ...more } : one)));
    return null;
  };
  const store = async () => {
    const wrong = columnsFault(rows);
    setFault(wrong);
    if (wrong) return;
    const Body = isUsual(category, rows, uses)
      ? { IsDefault: true }
      : { IsDefault: false, Items: rows.map(({ key: _, ...one }) => one) };
    const saved = await save({ Path: { Category: category }, Body }, { etag });
    again("DisplayFields");
    if (!saved.ok) return setFault(faultText(saved.error));
    onSaved();
  };
  const left = without(all, rows);
  return (
    <>
      <div className={styles.head}>
        <div>
          <h2>{title}</h2>
          <p className={setup.quiet}>Setup &gt; Display Fields</p>
          {readOnly && <p className={setup.quiet}>You may look at it only.</p>}
        </div>
        <Button
          {...allowed}
          onPress={() => {
            put(usualColumns(category, uses).map((one, at) => ({ ...one, key: next + at })));
            setNext(next + 1000);
          }}
        >
          Set to Default
        </Button>
        <Button
          kind="primary"
          busy={isSaving}
          {...allowed}
          {...(!isChanged && { why: "Nothing has changed" })}
          onPress={() => void store()}
        >
          Save
        </Button>
      </div>
      {fault && <p role="alert">{fault}</p>}
      <div className={styles.beside}>
        <Card title="Fields Showing" level={3}>
          <p className={setup.quiet}>Drag to move, click to change.</p>
          {rows.length === 0 ? (
            <Nothing>None: this list shows none of them.</Nothing>
          ) : (
            <EditList
              label="Fields showing"
              rows={rows}
              rowKey={({ key }) => key}
              nameOf={(row) => row.InternalName || row.Description}
              onOrder={
                readOnly ? undefined : (keys) => put(keys.flatMap((key) => rows.filter((one) => one.key === key)))
              }
              columns={[
                {
                  id: "name",
                  head: "FieldName",
                  kind: "show",
                  show: (row) => <strong>{row.InternalName || row.Description}</strong>,
                },
                {
                  id: "text",
                  head: "New Descript",
                  kind: "text",
                  text: (row) => (isPatField(row) ? row.DescriptionOverride : row.Description),
                  mayEdit: () => !readOnly,
                  onSave: async (row, text) =>
                    change(row, isPatField(row) ? { DescriptionOverride: text } : { Description: text }),
                },
                {
                  id: "width",
                  head: "Width",
                  width: "5rem",
                  kind: "text",
                  text: (row) => String(row.ColumnWidth),
                  mayEdit: () => !readOnly,
                  maxLength: 4,
                  onSave: async (row, text) => widthFault(text) ?? change(row, { ColumnWidth: Number(text) }),
                },
              ]}
              {...(!readOnly && {
                menu: (row: Row) => [
                  {
                    text: "Take it away",
                    isDanger: true,
                    ...(isNeeded(category, row) && { why: "This field can't be removed" }),
                    onSelect: () => put(rows.filter((one) => one !== row)),
                  },
                ],
              })}
            />
          )}
        </Card>
        <Card title="Available Fields" level={3}>
          {left.length === 0 && <p className={setup.quiet}>All of them show.</p>}
          <ul className={styles.available}>
            {left.map((one) => (
              <li key={one.InternalName || one.Description}>
                <Button
                  kind="subtle"
                  icon="add"
                  {...allowed}
                  onPress={() => {
                    put([...rows, { ...one, key: next }]);
                    setNext(next + 1);
                  }}
                >
                  {one.InternalName || one.Description}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {rows.some(({ ColumnWidth }) => ColumnWidth > 0) && <Looks rows={rows} />}
    </>
  );
}

/** What stands under a heading, in invented entries. */
const entries: readonly (readonly [RegExp, string, string])[] = [
  [/date|began|visit|DOB|paid on/i, "12/10/2026", "12/17/2026"],
  [/phone|ph$/i, "(555) 010-0100", "(555) 010-0101"],
  [
    /charge|credit|balance|fee|amount|paid|writeoff|port|deduct|est|allowed|production|bal$|owed|aging|\d+-\d+/i,
    "182.00",
    "50.00",
  ],
  [/patnum|number|num$|#|id$/i, "912", "915"],
  [/prov/i, "EXAM", "HYG"],
  [/^(tth|th|tooth)$/i, "14", "3"],
  [/surf/i, "MO", ""],
  [/code/i, "EX001", "EX002"],
  [/description|descript|reference|note/i, "Filling", "Payment, card"],
  [/name|patient|guarantor|subscriber|sub/i, "Demo, Ines", "Demo, Leo"],
  [/age|interval|days|#/i, "34", "9"],
];
const entryOf = (name: string, at: 1 | 2): string => entries.find(([like]) => like.test(name))?.[at] ?? "";

function Looks({ rows }: { rows: readonly Row[] }) {
  return (
    <Card title="How it looks" level={3}>
      <p className={setup.quiet}>With invented entries, each column as wide as it says.</p>
      <div className={styles.looks}>
        {[0, 1, 2].map((line) => (
          <div key={line} data-head={line === 0} aria-hidden={line > 0}>
            {rows.map((row) => (
              <span key={row.key} style={{ width: `${row.ColumnWidth}px` }}>
                {line === 0 ? headOf(row) : entryOf(row.InternalName, line === 1 ? 1 : 2)}
              </span>
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
}
