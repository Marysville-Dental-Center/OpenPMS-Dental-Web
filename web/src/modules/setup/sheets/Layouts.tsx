// SPDX-License-Identifier: AGPL-3.0-or-later
// The layouts of sheets (FormSheetDefs.cs): the practice's own, and those that come with the program.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { type Saved, useSave } from "../../../app/saving";
import { ChoiceField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { faultText, useListsAgain } from "../asking";
import { type EditColumn, EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { Rows } from "../lists/Rows";
import { addressOf, NewLayout } from "./editor/NewLayout";
import { CountTooLong, type TooLongCounts } from "./fits";
import { builtIn } from "./kinds";
import { LayoutPanel } from "./LayoutPanel";
import { usePreview } from "./preview";
import styles from "./Sheets.module.css";
import { copyOf, type Def, inOrder, type Kind, kindName, nameOf } from "./sheets";

const where = "Setup > Forms and Notes";
const all = "";

export function Layouts() {
  const { lists, error, refetch } = useLists("SheetDefs");
  const { missing } = useRights();
  const { history } = useRouter();
  const [kind, setKind] = useState<Kind | typeof all>(all);
  const copying = useCopy();
  const [made, setMade] = useState<number | null>(null);
  // Once the panel is gone: before that, something would still seem to wait in it.
  useEffect(() => {
    if (made) history.push(addressOf(made));
  }, [made, history]);
  const preview = usePreview();
  const own = useMemo(() => lists && inOrder(lists.SheetDefs), [lists]);
  const [tooLong, setTooLong] = useState<TooLongCounts>(new Map());
  const kinds = [...new Set([...(own ?? []).map(({ SheetType }) => SheetType), ...builtIn.map((one) => one.kind)])];
  const isShown = (one: Kind) => kind === all || one === kind;
  return (
    <>
      <Rows<Def, Def>
        title="Sheets"
        where={where}
        one="layout"
        about="Your own layouts for forms, letters, labels, slips and bills. Their fields are changed in the Windows app."
        rows={own?.filter(({ SheetType }) => isShown(SheetType))}
        error={error}
        onRetry={refetch}
        allowed={missing("Setup")}
        rowKey={({ SheetDefNum }) => SheetDefNum}
        nameOf={nameOf}
        wordsOf={({ Description, SheetType }) => [Description, kindName(SheetType)]}
        columns={columnsWith(tooLong)}
        sieve={
          <ChoiceField
            label="Kind"
            value={kind}
            choices={[
              { value: all, text: "All" },
              ...kinds
                .map((value) => ({ value, text: kindName(value) }))
                .sort((one, other) => one.text.localeCompare(other.text, "en-US")),
            ]}
            onChange={setKind}
          />
        }
        menuOf={(def) => [
          { text: "Edit", onSelect: () => history.push(addressOf(def.SheetDefNum)) },
          { text: "Preview", ...preview.blockedOf(def), onSelect: () => preview.show(def) },
          { text: "Copy", ...missing("Setup"), onSelect: () => void copying.copy(def) },
        ]}
        panelOf={(def) => (def ? <LayoutPanel def={def} {...copying} /> : <NewLayout onMade={setMade} />)}
      />
      {own && <CountTooLong defs={own} onCounted={setTooLong} />}
      <ListPage
        title="Built-in Sheets"
        where={`${where} > Sheets`}
        about="They come with the program and never change. To have one of your own, copy it in the Windows app."
        isReady
        error={null}
        onRetry={refetch}
      >
        <EditList
          label="Built-in Sheets"
          rows={builtIn.filter((one) => isShown(one.kind))}
          rowKey={(one) => builtIn.indexOf(one)}
          nameOf={({ name }) => name}
          columns={[
            { id: "name", head: "Description", kind: "show", show: ({ name }) => name },
            { id: "kind", head: "Kind", width: "12rem", kind: "show", show: (one) => kindName(one.kind) },
          ]}
        />
      </ListPage>
    </>
  );
}

/** Under the kind stands how many texts don't fit, once the list is there and they are counted. */
const columnsWith = (tooLong: TooLongCounts): readonly EditColumn<Def>[] => [
  { id: "name", head: "Description", kind: "show", show: nameOf },
  {
    id: "kind",
    head: "Kind",
    width: "11rem",
    kind: "show",
    show: ({ SheetDefNum, SheetType }) => {
      const count = tooLong.get(SheetDefNum) ?? 0;
      return (
        <span className={styles.kind}>
          {kindName(SheetType)}
          {count > 0 && <Mark kind="attention">{count === 1 ? "1 text doesn't fit" : `${count} texts don't fit`}</Mark>}
        </span>
      );
    },
  },
  {
    id: "mobile",
    head: "Use Mobile Layout",
    width: "10rem",
    kind: "show",
    isExtra: true,
    show: ({ HasMobileLayout }) => HasMobileLayout && <Mark>On phones too</Mark>,
  },
];

export interface Copying {
  copy: (def: Def) => Promise<boolean>;
  isCopying: boolean;
}

/** A second layout like this one. It lives with the page: when an answer was lost, the same copy is asked for again and no third one is made. */
function useCopy(): Copying {
  const { save, isSaving } = useSave("saveSheetDef");
  const [isReading, setReading] = useState(false);
  const again = useListsAgain();
  const tell = useTell();
  const copy = async (def: Def): Promise<boolean> => {
    setReading(true);
    let saved: Saved<"saveSheetDef">;
    try {
      const { data } = await read("getSheetDefWhole", { Path: { SheetDefNum: def.SheetDefNum } });
      const Body: Operations["saveSheetDef"]["Body"] = copyOf(data);
      saved = await save({ Body });
    } catch (error) {
      saved = { ok: false, error };
    }
    setReading(false);
    if (!saved.ok) {
      tell({ kind: "danger", text: faultText(saved.error) });
      return false;
    }
    again("SheetDefs", "SheetFieldDefs");
    tell({ kind: "done", text: `${nameOf(def)} is copied as ${saved.data.SheetDef.Description}.` });
    return true;
  };
  return { copy, isCopying: isSaving || isReading };
}
