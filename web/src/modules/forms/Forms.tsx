// SPDX-License-Identifier: AGPL-3.0-or-later
// A patient's sheets, eForms and scanned forms (docs/pages/patient-forms.md).
import { useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { useApi } from "../../app/data";
import { defsOf, useLists } from "../../app/lists";
import { anyModule, blockedOpening, useOpening } from "../../app/opening";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { phone, upright, useMedia } from "../../app/useMedia";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Status } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading } from "../../ui/States";
import { AddEForm } from "./AddEForm";
import { AddSheet } from "./AddSheet";
import { ByItself } from "./eform/ByItself";
import styles from "./Forms.module.css";
import { ImportEForm } from "./import/ImportEForm";
import { ImportSheet } from "./import/ImportSheet";
import { later } from "./later";
import {
  addressOf,
  awaitsImport,
  type FormRow,
  hasKioskForms,
  keyOf,
  kindOf,
  readView,
  shownOf,
  shows,
  sorts,
  statusOf,
  type View,
  viewText,
  whyNoCopy,
  whyNoImport,
} from "./list";
import { listOf, refusedText } from "./reading";
import { momentText } from "./records";

const title = "Forms";

export function Forms({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient, above.</p>
      </Empty>
    </div>
  );
}

/** What one chose last, here at once and kept for the person. */
function useView(): [View, (changes: Partial<View>) => void] {
  const { lists } = useLists("UserOdPrefs");
  const { save } = useSave("setUserOdPrefs");
  const [chosen, setChosen] = useState<View | null>(null);
  const kept = readView(lists?.UserOdPrefs.find(({ FkeyType }) => FkeyType === "PatientFormsView")?.ValueString);
  const view = chosen ?? kept;
  return [
    view,
    (changes) => {
      const next = { ...view, ...changes };
      setChosen(next);
      // If it can't be kept, it lasts as long as the page: nobody needs to hear of it.
      void save({ Body: { Items: [{ FkeyType: "PatientFormsView", ValueString: viewText(next) }] } });
    },
  ];
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const { history } = useRouter();
  const rights = useRights();
  const { open, close } = useSidePanel();
  const [view, setView] = useView();
  const opening = useOpening(PatNum, anyModule);
  // Who may open the patient may read the forms too: the permissions of the one are among those of the other.
  const answer = useApi("getPatientForms", listOf(PatNum).inputs, { isOn: opening.isOpen });
  const { lists } = useLists("Defs");
  const rows: readonly FormRow[] | undefined = answer.data?.data.Forms;
  // Each is asked about once. What came of it stays, though the list says then that nothing is due any more.
  const [asked, setAsked] = useState<readonly FormRow[]>([]);
  const begun = useRef(new Set<number>());
  useEffect(() => {
    const due = (rows ?? []).filter(
      ({ IsImportDue, EFormNum }) => IsImportDue && EFormNum && !begun.current.has(EFormNum),
    );
    for (const { EFormNum = 0 } of due) begun.current.add(EFormNum);
    if (due.length > 0) setAsked((all) => [...all, ...due]);
  }, [rows]);
  const shown = useMemo(() => shownOf(rows ?? [], view), [rows, view]);

  const [address, setAddress] = useAddress();
  const Import = /^[1-9]\d{0,15}$/.test(address.Import ?? "") ? Number(address.Import) : null;
  const importOf = useCallback(
    ({ SheetNum, EFormNum }: Pick<FormRow, "SheetNum" | "EFormNum">) =>
      setAddress({ Import: String(SheetNum || EFormNum), Is: SheetNum ? undefined : "eForm" }),
    [setAddress],
  );
  // Back doesn't lead to an import that is done.
  const endImport = () => setAddress({ Import: undefined, Is: undefined }, { replace: true });

  /** A form that was just made comes selected. */
  const [selected, setSelected] = useState<ReadonlySet<Key>>(
    () => new Set(/^[1-9]\d{0,15}$/.test(address.Selected ?? "") ? [`sheet ${Number(address.Selected)}`] : []),
  );
  const grid = useRef<GridHandle>(null);
  const isThere = rows !== undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the list is there
  useEffect(() => {
    const [made] = selected;
    if (isThere && made !== undefined) grid.current?.scrollTo(made);
  }, [isThere]);

  const go = (to: string) => history.push(to);
  const isPhone = useMedia(phone);
  const isSmall = useMedia(upright) || isPhone;
  const columns = useMemo((): readonly Column<FormRow>[] => {
    const categories = new Map(
      defsOf(lists?.Defs ?? [], "ImageCats", { withHidden: true }).map((def) => [def.DefNum, def.ItemName]),
    );
    const all: readonly Column<FormRow>[] = [
      { id: "type", head: "Type", width: 92, text: kindOf },
      {
        id: "when",
        head: "Date/Time",
        width: 168,
        text: ({ DateTime }) => momentText(DateTime),
        sortBy: ({ DateTime }) => DateTime,
      },
      {
        id: "description",
        head: "Description",
        width: 180,
        grow: 3,
        text: ({ Description }) => Description,
        look: (row) => ({ isBold: awaitsImport(row) || (row.ShowInTerminal ?? 0) > 0 }),
      },
      {
        id: "status",
        head: "Status",
        width: 130,
        grow: 1,
        text: (row) => statusOf(row)?.text ?? "",
        show: (row) => {
          const status = statusOf(row);
          return status && <Status kind={status.kind}>{status.text}</Status>;
        },
      },
      {
        id: "import",
        head: "Import",
        width: 92,
        text: () => "",
        show: (row) =>
          awaitsImport(row) && (
            <span className={styles.inRow}>
              <Button onPress={() => importOf(row)}>Import</Button>
            </span>
          ),
      },
      {
        id: "kiosk",
        head: "Kiosk",
        width: 60,
        text: ({ ShowInTerminal }) => (ShowInTerminal ? String(ShowInTerminal) : ""),
        sortBy: ({ ShowInTerminal }) => ShowInTerminal || null,
      },
      {
        id: "category",
        head: "Image Category",
        width: 130,
        grow: 1,
        text: ({ DocCategory }) => categories.get(DocCategory ?? 0) ?? "",
      },
      {
        id: "submitted",
        head: "Submitted",
        width: 100,
        text: ({ DateTimeSubmitted }) => shortDate(DateTimeSubmitted?.slice(0, 10)),
        sortBy: ({ DateTimeSubmitted }) => DateTimeSubmitted ?? null,
        hint: ({ DateTimeSubmitted }) => momentText(DateTimeSubmitted) || undefined,
      },
      {
        id: "updated",
        head: "Updated",
        width: 100,
        isExtra: true,
        text: ({ DateTEdited }) => shortDate(DateTEdited?.slice(0, 10)),
        sortBy: ({ DateTEdited }) => DateTEdited,
      },
    ];
    if (!isSmall) return all;
    // Which form it is and what is to be done with it, without going sideways.
    const first = new Map([
      ["description", isPhone ? 96 : 180],
      ["import", 72],
      ["status", 100],
    ]);
    return [
      ...[...first].flatMap(([id, width]) =>
        all.filter((column) => column.id === id).map((one) => ({ ...one, width })),
      ),
      ...all.filter(({ id }) => !first.has(id)),
    ];
  }, [lists, importOf, isSmall, isPhone]);

  const menu = ([row]: readonly FormRow[]): MenuEntries => {
    if (!row) return [];
    const from = (how: string) => `/forms/0?PatNum=${PatNum}&From=${row.SheetNum}&How=${how}`;
    return [
      { text: "Open", icon: "open", keys: "Enter", why: whyNotOpen(row), onSelect: () => go(addressOf(row, PatNum)) },
      {
        text: "Import",
        why: whyNoImport(row),
        onSelect: () => importOf(row),
      },
      "line",
      { text: "Pre-Fill", why: whyNoCopy(row) ?? later("form-fill"), onSelect: () => go(from("prefill")) },
      { text: "Copy", why: whyNoCopy(row) ?? later("form-fill"), onSelect: () => go(from("copy")) },
    ];
  };
  const error = opening.error ?? (rows ? null : answer.error);
  const trouble = error ? troubleOf(error) : null;
  const refusal = opening.blocked ? blockedOpening(opening.blocked) : refusedText(error);
  if (Import && opening.isOpen)
    return address.Is === "eForm" ? (
      <ImportEForm key={`eform ${Import}`} PatNum={PatNum} EFormNum={Import} onClose={endImport} />
    ) : (
      <ImportSheet key={Import} PatNum={PatNum} SheetNum={Import} onClose={endImport} />
    );
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        actions={
          <>
            <Button
              icon="add"
              why={opening.isOpen ? undefined : "The patient isn't open yet."}
              onPress={() => void open(<AddEForm PatNum={PatNum} onClose={close} />, { name: "add eForm" })}
            >
              Add eForm
            </Button>
            <Button
              kind="primary"
              icon="add"
              why={opening.isOpen ? undefined : "The patient isn't open yet."}
              onPress={() => void open(<AddSheet PatNum={PatNum} onClose={close} />, { name: "add sheet" })}
            >
              Add Sheet
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                {
                  text: "Kiosk",
                  why: hasKioskForms(rows ?? [])
                    ? later("kiosk")
                    : "No forms of this patient are set to show in the kiosk.",
                  onSelect: () => go("/kiosk"),
                },
                "line",
                {
                  text: "Setup of sheets and eForms",
                  why: later("forms-setup"),
                  ...rights.missing("Setup"),
                  onSelect: () => go("/setup/forms"),
                },
                {
                  text: "Setup of options",
                  why: later("forms-setup"),
                  ...rights.missing("Setup"),
                  onSelect: () => go("/setup/forms?view=options"),
                },
                {
                  text: "Setup of image categories",
                  why: later("definitions"),
                  ...rights.missing("DefEdit"),
                  onSelect: () => go("/setup/definitions/image-categories"),
                },
              ]}
            >
              More
            </MenuButton>
          </>
        }
      >
        <Segments
          label="Show"
          value={view.show}
          segments={shows.map((value) => ({ value, text: value }))}
          onChange={(show) => setView({ show })}
        />
        <MenuButton
          entries={sorts.map((sort) => ({
            text: sort,
            isChecked: sort === view.sort,
            onSelect: () => setView({ sort }),
          }))}
        >
          {`Sort by ${view.sort}`}
        </MenuButton>
      </PageHead>
      {refusal ? (
        <Empty title={refusal.title}>
          <p>{refusal.text}</p>
        </Empty>
      ) : trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={opening.isOpen ? () => void answer.refetch() : opening.retry}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : rows ? (
        <>
          {asked.length > 0 && (
            <div className={styles.asked}>
              {asked.map(({ EFormNum = 0, Description }) => (
                <ByItself
                  key={EFormNum}
                  PatNum={PatNum}
                  EFormNum={EFormNum}
                  Description={Description}
                  onImport={() => importOf({ EFormNum })}
                  onClose={() => setAsked((all) => all.filter((one) => one.EFormNum !== EFormNum))}
                />
              ))}
            </div>
          )}
          <div className={styles.list}>
            <Grid
              label="Forms of the patient"
              rows={shown}
              columns={columns}
              rowKey={keyOf}
              handle={grid}
              selected={selected}
              onSelect={setSelected}
              onOpen={(row) => !whyNotOpen(row) && go(addressOf(row, PatNum))}
              menu={menu}
              empty={rows.length > 0 ? `No ${view.show} here.` : "This patient has no forms yet."}
            />
          </div>
        </>
      ) : (
        <Loading />
      )}
    </div>
  );
}

const whyNotOpen = (row: FormRow) => (kindOf(row) === "Document" ? undefined : later("form-fill"));
