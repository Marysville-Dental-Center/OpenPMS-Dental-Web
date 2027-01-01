// SPDX-License-Identifier: AGPL-3.0-or-later
// Procedure Codes - Fee Schedules (FormProcCodes2.cs): all codes by category, with the fees of up to three schedules side by side.
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";

import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../../ui/grid/Grid";
import { MenuButton } from "../../../ui/Menu";
import { PickManyField } from "../../../ui/PickField";
import { faultText, useListsAgain } from "../asking";
import { categories as definitions } from "../categories";
import { addressOf } from "../definitions";
import { ListPage } from "../ListPage";
import { CodeFilePanel } from "./CodeFilePanel";
import { CodePanel } from "./CodePanel";
import { nCodesImport } from "./codeFile";
import { FeeCell } from "./FeeCell";
import { FeeChoice } from "./FeeChoice";
import { feeText, groupsIn, type Place, schedsShown, type Whose, whose } from "./fees";
import { toFile } from "./file";
import { ImportPanel } from "./ImportPanel";
import { type Code, codesShown, type Row, rowsOf, type Sieve, type Sort, sorts } from "./list";
import { NewCodePanel } from "./NewCodePanel";
import { nCodes } from "./nCodes.data";
import styles from "./ProcedureCodes.module.css";
import { ScheduleNotes } from "./ScheduleNotes";
import { type FeeColumn, feeIn, useFeeSave, useFees, useMayEditFee } from "./useFees";

const needed = [
  "ProcedureCodes",
  "ProcCodeNotes",
  "Defs",
  "Prefs",
  "FeeScheds",
  "Clinics",
  "Providers",
  "Userods",
] as const;
export type CodeLists = Lists<(typeof needed)[number]>;

/** What is chosen for one column. The schedule 0 is none. */
export interface Chosen extends Place {
  group: number;
}
const nothing: Chosen = { sched: 0, clinic: 0, provider: 0, group: 0 };
const kindsOfFee: readonly Whose[] = ["Default", "Provider", "Clinic", "Provider and Clinic"];

export function ProcedureCodes() {
  const { lists, error, refetch } = useLists(...needed);
  const me = useApi("getAuthMe", {}).data?.data;
  const isReady = lists !== undefined && me !== undefined;
  if (isReady) return <Codes lists={lists} clinics={me.Clinics} />;
  return (
    <ListPage title="Procedure Codes" where="Lists" isReady={false} error={error} onRetry={refetch}>
      {null}
    </ListPage>
  );
}

function Codes({ lists, clinics }: { lists: CodeLists; clinics: Schemas["AuthMe"]["Clinics"] }) {
  const today = useToday();
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const { history } = useRouter();
  const go = (address: string) => history.push(address);
  const again = useListsAgain();
  const preference = useSave("savePreferences");
  const clear = useSave("clearTCodes");
  const bring = useSave("applyProcedureCodeImport");
  const { Prefs, Defs } = lists;
  const isHiddenUsual = isPrefOn(Prefs, "ProcCodeListShowHidden");
  const [sieve, setSieve] = useState<Sieve>(() => ({
    typed: "",
    categories: new Set(),
    withHidden: isHiddenUsual,
    sort: sorts[Number(prefOf(Prefs, "ProcCodeListSortOrder"))] ?? "Category",
  }));
  const [asOf, setAsOf] = useState<Day | null>(null);
  const day = asOf ?? today;
  const isToday = day === today;

  const scheds = useMemo(() => schedsShown(lists.FeeScheds), [lists.FeeScheds]);
  const ownClinic = clinics.IsRestricted ? clinics.DefaultClinicNum || clinics.ClinicNums[0] || 0 : 0;
  const [typedChoice, setChoice] = useState<readonly Chosen[]>([nothing, nothing, nothing]);
  const isGrouped = clinics.Enabled && isPrefOn(Prefs, "ShowFeeSchedGroups");
  const groupRows = useApi("listFeeSchedGroups", { Query: { Limit: 1000 } }, { isOn: isGrouped });
  const groups = useMemo(
    () =>
      groupsIn(groupRows.data?.data.Items ?? []).filter(({ clinics: some }) =>
        some.some((one) => !clinics.IsRestricted || clinics.ClinicNums.includes(one)),
      ),
    [groupRows.data, clinics],
  );
  /** The first column has always a schedule; one that was hidden meanwhile is gone. */
  const chosen = typedChoice.map((one, at): Chosen => {
    const sched = scheds.find(({ FeeSchedNum }) => FeeSchedNum === one.sched) ?? (at === 0 ? scheds[0] : undefined);
    if (!sched) return nothing;
    if (sched.IsGlobal) return { ...nothing, sched: sched.FeeSchedNum };
    const isNew = one.sched === 0;
    return { ...one, sched: sched.FeeSchedNum, clinic: isNew ? ownClinic : one.clinic };
  });
  const columnsOfFees = chosen.map(({ group: key, ...place }): FeeColumn | null => {
    const sched = scheds.find(({ FeeSchedNum }) => FeeSchedNum === place.sched);
    if (!sched) return null;
    const group = groups.find((one) => one.key === key && one.sched === sched.FeeSchedNum);
    return { sched, group, place: { ...place, clinic: group?.clinics[0] ?? place.clinic } };
  });
  const fees = useFees(
    columnsOfFees.flatMap((one) => (one ? [one.sched.FeeSchedNum] : [])),
    day,
  );
  const clinicName = useCallback(
    (key: number) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === key)?.Abbr ?? "Default",
    [lists.Clinics],
  );
  const put = useFeeSave(today, isToday ? null : day, { groups, isGrouped, clinicName });
  const blocked = useMayEditFee(clinics);

  const categories = useMemo(() => defsOf(Defs, "ProcCodeCats", { withHidden: true }), [Defs]);
  const codes = useMemo(
    () => codesShown(lists.ProcedureCodes, categories, sieve),
    [lists.ProcedureCodes, categories, sieve],
  );
  const rows = useMemo(() => rowsOf(codes, categories, sieve.sort), [codes, categories, sieve.sort]);
  const set = (change: Partial<Sieve>) => setSieve({ ...sieve, ...change });
  const colorOf = (kind: Whose) =>
    fromArgb(defsOf(Defs, "FeeColors").find(({ ItemName }) => ItemName === kind)?.ItemColor ?? 0) ?? "#000000";

  const grid = useRef<HTMLDivElement>(null);
  const handle = useRef<GridHandle>(null);
  const moveTo = (column: number, from: number, by: 1 | -1) => {
    const next = codes[codes.findIndex(({ CodeNum }) => CodeNum === from) + by];
    const field = () => grid.current?.querySelector<HTMLInputElement>(`[data-cell="${column}-${next?.CodeNum}"]`);
    if (!next) return (document.activeElement as HTMLElement | null)?.blur();
    handle.current?.scrollTo(next.CodeNum);
    const there = field();
    if (there) there.focus();
    else requestAnimationFrame(() => requestAnimationFrame(() => field()?.focus()));
  };

  const isMedical = isPrefOn(Prefs, "PracticeIsMedicalOnly");
  const shownCategories = categories.filter(({ IsHidden }) => !IsHidden);
  const edit = (code: Code) =>
    void open(
      <CodePanel
        key={code.CodeNum}
        code={code}
        lists={lists}
        clinics={clinics}
        isMedical={isMedical}
        readOnly={!may("ProcCodeEdit")}
        onClose={close}
      />,
    );
  const add = () =>
    void open(
      <NewCodePanel codes={lists.ProcedureCodes} categories={shownCategories} isMedical={isMedical} onClose={close} />,
      { name: "new code" },
    );
  const makeUsual = async () => {
    const text = `From now on the list opens ${sieve.withHidden ? "with" : "without"} the hidden categories, for everybody.`;
    if (!(await ask({ title: "Set the Show Hidden checkbox to default to current status?", text, yes: "Set it" })))
      return;
    const ValueString = sieve.withHidden ? "1" : "0";
    const saved = await preference.save({ Body: { Items: [{ PrefName: "ProcCodeListShowHidden", ValueString }] } });
    tell(saved.ok ? { kind: "done", text: "Done" } : { kind: "danger", text: faultText(saved.error) });
    again("Prefs");
  };
  const save = async () => {
    const text = `Only the ${codes.length} codes showing in this list will be exported, without their fees.`;
    if (!(await ask({ title: "Export the codes?", text, yes: "Export" }))) return;
    const file = URL.createObjectURL(new Blob([toFile(codes)], { type: "application/xml" }));
    const link = document.createElement("a");
    link.href = file;
    link.download = "ProcCodes.xml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(file), 10_000);
  };
  const clearTs = async () => {
    const text =
      "Those that came with the trial version and nobody has used are deleted, with their fees. The others go into the hidden category Obsolete.";
    if (!(await ask({ title: "Delete the codes that begin with T?", text, yes: "Delete", isDanger: true }))) return;
    const saved = await clear.save({ Body: {} });
    const done = saved.ok
      ? `${saved.data.CountDeleted} codes deleted, ${saved.data.CountMoved} moved to Obsolete.`
      : "";
    tell(saved.ok ? { kind: "done", text: done } : { kind: "danger", text: faultText(saved.error) });
    again("ProcedureCodes", "Defs");
  };
  const forTools = { ...missing("ProcCodeEdit"), ...missing("SecurityAdmin") };
  const addNs = async () => {
    const text = `${nCodes.length} codes for visits without a fee, like a seat or an adjustment, in the category No Fee. Those that are here already stay as they are.`;
    if (!(await ask({ title: "Add the N codes?", text, yes: "Add them" }))) return;
    const saved = await bring.save({ Body: nCodesImport() });
    tell(
      saved.ok
        ? { kind: "done", text: `Procedure codes inserted: ${saved.data.CountAdded}` }
        : { kind: "danger", text: faultText(saved.error) },
    );
    again("ProcedureCodes", "Defs");
  };
  const notesOf = ({ sched, place }: FeeColumn) =>
    void open(
      <ScheduleNotes
        sched={sched}
        clinic={place.clinic}
        clinics={clinics.Enabled ? lists.Clinics : []}
        users={lists.Userods}
        onClose={close}
      />,
    );

  const columns: readonly Column<Row>[] = [
    {
      id: "descript",
      head: "Description",
      width: 130,
      grow: 1,
      text: (row) => ("code" in row ? row.code.Descript : ""),
    },
    { id: "abbr", head: "Abbr", width: 80, text: (row) => ("code" in row ? row.code.AbbrDesc : "") },
    { id: "code", head: "Code", width: 66, text: (row) => ("code" in row ? row.code.ProcCode : "") },
    ...columnsOfFees.flatMap((column, at): Column<Row>[] => {
      if (!column) return [];
      const why = blocked(column);
      const textOf = (row: Row) => ("code" in row ? feeText(feeIn(fees.index, row.code.CodeNum, column)) : "");
      return [
        {
          id: `fee${at + 1}`,
          head: `Fee ${at + 1}`,
          width: 88,
          align: "right",
          text: textOf,
          sortBy: (row) => ("code" in row ? (feeIn(fees.index, row.code.CodeNum, column)?.Amount ?? -1) : null),
          show: (row) => {
            if (!("code" in row)) return null;
            const { code } = row;
            const fee = feeIn(fees.index, code.CodeNum, column);
            const kind = fee && whose(fee);
            return (
              <FeeCell
                name={`${code.ProcCode}, ${column.sched.Description}`}
                cell={`${at}-${code.CodeNum}`}
                text={feeText(fee)}
                color={kind ? colorOf(kind) : undefined}
                title={kind}
                why={why.needs ? `Needs the permission "${why.needs}"` : why.why}
                onDone={(text) => put(text, fee, column, code)}
                onMove={(by) => moveTo(at, code.CodeNum, by)}
              />
            );
          },
        },
      ];
    }),
  ];
  const firstBlocked = columnsOfFees[0] ? blocked(columnsOfFees[0]) : {};
  const mayType = !firstBlocked.needs && !firstBlocked.why;
  return (
    <ListPage
      title="Procedure Codes"
      where="Lists"
      isReady
      error={null}
      onRetry={() => {}}
      allowed={missing("ProcCodeEdit")}
      onAdd={add}
      actions={
        <>
          <Button
            {...missing("DefEdit")}
            onPress={() => {
              const own = definitions.find(({ category }) => category === "ProcCodeCats");
              if (own) go(addressOf(own));
            }}
          >
            Edit Categories
          </Button>
          <Button {...missing("FeeSchedEdit")} onPress={() => go("/setup/fees")}>
            Fee Scheds
          </Button>
          <MenuButton
            label="More for procedure codes"
            entries={[
              ...columnsOfFees.flatMap((column) =>
                column
                  ? [{ text: `View Fee Schedule Notes: ${column.sched.Description}`, onSelect: () => notesOf(column) }]
                  : [],
              ),
              { text: "Fee Tools", ...missing("FeeSchedEdit"), onSelect: () => go("/setup/fees?view=tools") },
              "line",
              {
                text: "Import",
                ...missing("DefEdit"),
                onSelect: () =>
                  void open(<ImportPanel categories={categories} codes={lists.ProcedureCodes} onClose={close} />, {
                    name: "import codes",
                  }),
              },
              {
                text: "Export",
                ...(codes.length === 0 && { why: "No procedure codes are displayed for export." }),
                onSelect: () => void save(),
              },
              {
                text: "D Codes from a file",
                ...forTools,
                onSelect: () =>
                  void open(
                    <CodeFilePanel
                      categories={defsOf(Defs, "ProcCodeCats", { withHidden: true })}
                      codes={lists.ProcedureCodes}
                      onClose={close}
                    />,
                    { name: "import D codes" },
                  ),
              },
              { text: "Add the N codes", ...forTools, onSelect: () => void addNs() },
              {
                text: "Delete the T codes",
                isDanger: true,
                ...missing("SecurityAdmin"),
                onSelect: () => void clearTs(),
              },
              "line",
              {
                text: "Show Hidden: make this the default",
                ...missing("Setup"),
                ...(sieve.withHidden === isHiddenUsual && { why: "It is the default already." }),
                onSelect: () => void makeUsual(),
              },
            ]}
          >
            More
          </MenuButton>
        </>
      }
    >
      <div className={styles.sieve}>
        <div className={styles.find}>
          <TextField
            label="By Descript, Abbrev or Code"
            type="search"
            value={sieve.typed}
            onChange={(typed) => set({ typed })}
          />
          <PickManyField
            label="Categories"
            things="categories"
            none="All categories"
            values={sieve.categories}
            choices={categories
              .filter(({ IsHidden }) => sieve.withHidden || !IsHidden)
              .map(({ DefNum, ItemName, IsHidden }) => ({
                value: DefNum,
                text: IsHidden ? `${ItemName} (hidden)` : ItemName,
              }))}
            onChange={(some) => set({ categories: some })}
          />
          <ChoiceField<Sort>
            label="Sort"
            value={sieve.sort}
            choices={sorts.map((value) => ({ value, text: value }))}
            onChange={(sort) => set({ sort })}
          />
          <DateField
            label="Fees as of"
            value={day}
            onChange={() => {}}
            onDone={(next) => setAsOf(next === today ? null : next)}
          />
          <CheckField
            label="Show Hidden"
            checked={sieve.withHidden}
            onChange={(withHidden) => set({ withHidden, ...(!withHidden && { categories: new Set() }) })}
          />
        </div>
        <div className={styles.choices}>
          {chosen.map((one, at) => (
            <FeeChoice
              // biome-ignore lint/suspicious/noArrayIndexKey: a column is its place
              key={at}
              label={`Fee ${at + 1}`}
              canBeNone={at > 0}
              value={one}
              scheds={scheds}
              groups={isGrouped ? groups : []}
              clinics={
                clinics.Enabled
                  ? lists.Clinics.filter(
                      ({ ClinicNum, IsHidden }) =>
                        !IsHidden && (!clinics.IsRestricted || clinics.ClinicNums.includes(ClinicNum)),
                    )
                  : null
              }
              hasDefault={!clinics.IsRestricted}
              providers={lists.Providers}
              onChange={(next) => setChoice(chosen.map((other, place) => (place === at ? next : other)))}
            />
          ))}
        </div>
      </div>
      {scheds.length === 0 && <Bar kind="info">You must have at least one fee schedule created.</Bar>}
      {Boolean(fees.error) && (
        <Bar kind="danger" actions={<Button onPress={fees.retry}>Try again</Button>}>
          {`The fees could not be read. ${faultText(fees.error)}`}
        </Bar>
      )}
      <div ref={grid} className={styles.grid}>
        <Grid
          label={isToday ? "Procedures" : `Procedures - fees as of ${shortDate(day)}`}
          rows={rows}
          columns={columns}
          rowKey={(row) => ("code" in row ? row.code.CodeNum : `category ${row.key}`)}
          heading={(row) => ("heading" in row ? row.heading : undefined)}
          onOpen={(row) => "code" in row && edit(row.code)}
          menu={([row]) =>
            row && "code" in row
              ? [
                  {
                    text: may("ProcCodeEdit") ? "Edit Procedure Code" : "Look at the code",
                    onSelect: () => edit(row.code),
                  },
                ]
              : []
          }
          startsCompact
          handle={handle}
          empty="No code fits these filters."
        />
      </div>
      <p className={styles.foot}>
        <span>
          {`${codes.length} codes. `}
          {!fees.isReady
            ? "The fees are on their way."
            : mayType
              ? "Type in a fee to change it. Enter goes to the next one."
              : ""}
        </span>
        <span className={styles.colors}>
          Fee Colors:
          {kindsOfFee.map((kind) => (
            <span key={kind}>
              <span className={styles.dot} style={{ backgroundColor: colorOf(kind) }} />
              {kind}
            </span>
          ))}
        </span>
      </p>
    </ListPage>
  );
}
