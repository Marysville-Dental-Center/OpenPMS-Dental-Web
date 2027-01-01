// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance categories with their ranges of codes (FormInsCatsSetup.cs, FormInsCatEdit.cs, FormInsSpanEdit.cs).
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { useListsAgain, useSaid } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { RecordPanel } from "../RecordPanel";
import { changed, type Table, useTable } from "../table";
import styles from "./Insurance.module.css";
import { benefits, type Category, isUsualCode, percentShown, percentStored, type Span, spansOf } from "./rules";

const categories: Table<"CovCatNum"> = {
  lists: ["CovCats"],
  key: "CovCatNum",
  get: "getCovCat",
  create: "createCovCat",
  update: "updateCovCat",
};
const spanTable: Table<"CovSpanNum"> = {
  lists: ["CovSpans"],
  key: "CovSpanNum",
  get: "getCovSpan",
  create: "createCovSpan",
  update: "updateCovSpan",
  remove: "deleteCovSpan",
};

export function Categories() {
  const { lists, error, refetch } = useLists("CovCats", "CovSpans");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { save } = useTable<"CovCatNum", Category>(categories);
  const reorder = useSave("reorderCovCats");
  const reset = useSave("resetCovCats");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const allowed = missing("Setup");
  const rows = (lists?.CovCats ?? []).toSorted((one, other) => one.CovOrder - other.CovOrder);
  const edit = (row?: Category) =>
    void open(
      <CategoryPanel
        key={`category ${row?.CovCatNum ?? 0}`}
        row={row}
        place={rows.length}
        readOnly={!may("Setup")}
        onClose={close}
      />,
    );
  const editSpan = (category: Category, span?: Span) =>
    void open(
      <SpanPanel
        key={`span ${category.CovCatNum} ${span?.CovSpanNum ?? 0}`}
        category={category}
        span={span}
        readOnly={!may("Setup")}
        onClose={close}
      />,
    );
  const order = async (keys: readonly number[]) => {
    said(await reorder.save({ Body: { Items: keys.map((CovCatNum, CovOrder) => ({ CovCatNum, CovOrder })) } }));
    again("CovCats");
  };
  const setDefaults = async () => {
    const text =
      "This safely fixes the orders and spans: the ranges of codes that stand here are replaced. It affects all current patients who are using those categories.";
    if (!(await ask({ title: "Reset orders and spans to default?", text, yes: "Reset", isDanger: true }))) return;
    said(await reset.save({}), "The orders and spans are the default ones.");
    again("CovCats", "CovSpans");
  };
  return (
    <ListPage
      title="Insurance Categories"
      where="Setup > Family / Insurance"
      about="In the order in which they count, with their ranges of codes. Changes affect all patients."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => edit()}
      actions={
        <Button {...allowed} busy={reset.isSaving} onPress={() => void setDefaults()}>
          Set to Defaults
        </Button>
      }
    >
      <EditList
        label="Insurance categories"
        rows={rows}
        rowKey={(row) => row.CovCatNum}
        nameOf={(row) => row.Description}
        isQuiet={(row) => row.IsHidden}
        onOpen={edit}
        onOrder={may("Setup") ? (keys) => void order(keys) : undefined}
        columns={[
          { id: "name", head: "Category", kind: "show", show: (row) => row.Description || "(no name)" },
          {
            id: "spans",
            head: "Codes, from and to",
            kind: "show",
            show: (row) => (
              <span className={styles.spans}>
                {spansOf(row, lists?.CovSpans ?? []).map((span) => (
                  <button key={span.CovSpanNum} type="button" onClick={() => editSpan(row, span)}>
                    {`${span.FromCode} - ${span.ToCode}`}
                  </button>
                ))}
              </span>
            ),
          },
          {
            id: "benefit",
            head: "E-Benefit Category",
            kind: "show",
            isExtra: true,
            show: (row) => (row.EbenefitCat === "None" ? "" : row.EbenefitCat),
          },
          {
            id: "hidden",
            head: "Hidden",
            width: "4.5rem",
            kind: "switch",
            isOn: (row) => row.IsHidden,
            why: () => (may("Setup") ? undefined : "You may look at it only."),
            onChange: (row, IsHidden) =>
              void save(row, { IsHidden }).then((fault) => fault && tell({ kind: "danger", text: fault })),
          },
        ]}
        menu={(row) => [{ text: "Add Span", ...allowed, onSelect: () => editSpan(row) }]}
      />
    </ListPage>
  );
}

function CategoryPanel({
  row,
  place,
  readOnly,
  onClose,
}: {
  row: Category | undefined;
  place: number;
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, isSaving } = useTable<"CovCatNum", Category>(categories);
  return (
    <RecordPanel
      title={row ? "Edit Insurance Category" : "Add Insurance Category"}
      about="You cannot delete a category, but you can hide it. Changes affect all patients."
      first={{
        Description: row?.Description ?? "",
        percent: percentShown(row?.DefaultPercent ?? -1),
        EbenefitCat: row?.EbenefitCat ?? ("None" as Category["EbenefitCat"]),
        IsHidden: row?.IsHidden ?? false,
      }}
      readOnly={readOnly}
      faultOf={({ percent }) => (percentStored(percent) === null ? "Default Percent is 0 to 100, or blank." : null)}
      onSave={({ percent, ...rest }) => {
        const draft = { ...rest, DefaultPercent: percentStored(percent) ?? -1 };
        return save(row, row ? changed(draft, row) : { ...draft, CovOrder: place });
      }}
      isSaving={isSaving}
      onClose={onClose}
      fields={() => [
        { kind: "text", name: "Description", label: "Description", maxLength: 50 },
        { kind: "text", name: "percent", label: "Default Percent", isNumber: true },
        {
          kind: "choice",
          name: "EbenefitCat",
          label: "Electronic Benefit Category",
          choices: benefits.map((value) => ({ value, text: value })),
        },
        { kind: "switch", name: "IsHidden", label: "Is Hidden" },
      ]}
    />
  );
}

function SpanPanel({
  category,
  span,
  readOnly,
  onClose,
}: {
  category: Category;
  span: Span | undefined;
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, remove, isSaving } = useTable<"CovSpanNum", Span>(spanTable);
  const ask = useAsk();
  const tell = useTell();
  const erase = async () => {
    if (!span) return;
    const text = `${span.FromCode} - ${span.ToCode} of ${category.Description}`;
    if (!(await ask({ title: "Delete this range?", text, yes: "Delete", isDanger: true }))) return;
    const fault = await remove(span);
    if (fault) tell({ kind: "danger", text: fault });
    else onClose();
  };
  return (
    <RecordPanel
      title={span ? "Edit Ins Coverage Span" : "Add Span"}
      about={category.Description}
      first={{ FromCode: span?.FromCode ?? "", ToCode: span?.ToCode ?? "" }}
      readOnly={readOnly}
      faultOf={({ FromCode, ToCode }) => (FromCode > ToCode ? "From Code must be less than To Code." : null)}
      onSave={async (draft) => {
        const isUsual = isUsualCode(draft.FromCode) && isUsualCode(draft.ToCode);
        const text = "One of the codes is not a standard ADA code. Use anyway?";
        if (!isUsual && !(await ask({ title: "Not a standard code", text, yes: "Use it" }))) return undefined;
        return save(span, span ? changed(draft, span) : { ...draft, CovCatNum: category.CovCatNum });
      }}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        span &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => [
        { kind: "text", name: "FromCode", label: "From Code", maxLength: 15 },
        { kind: "text", name: "ToCode", label: "To Code", maxLength: 15 },
      ]}
    />
  );
}
