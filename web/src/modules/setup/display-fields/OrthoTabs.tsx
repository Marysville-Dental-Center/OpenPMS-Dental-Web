// SPDX-License-Identifier: AGPL-3.0-or-later
// Ortho Chart Tabs (FormOrthoChartSetup.cs, FrmOrthoChartTabEdit.xaml.cs): their names and their order. One is hidden, never deleted.

import { useState } from "react";
import type { ListRows } from "../../../app/lists";
import { useLists } from "../../../app/lists";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { faultText, useListsAgain } from "../asking";
import { changedSince } from "../draft";
import { EditList } from "../EditList";

type Tab = ListRows["OrthoChartTabs"];
interface Row {
  key: number;
  TabName: string;
  IsHidden: boolean;
}

export function OrthoTabs({ tabs, onClose }: { tabs: readonly Tab[]; onClose: () => void }) {
  const [known] = useState(() => tabs.map(({ OrthoChartTabNum }) => OrthoChartTabNum));
  const [start] = useState<readonly Row[]>(() =>
    tabs.map(({ OrthoChartTabNum: key, TabName, IsHidden }) => ({ key, TabName, IsHidden })),
  );
  const [rows, setRows] = useState(start);
  const [fault, setFault] = useState<string | null>(null);
  const newest = useLists("OrthoChartTabs").lists?.OrthoChartTabs;
  const { save, isSaving } = useSave("replaceOrthoChartTabs");
  const again = useListsAgain();
  useUnsaved(rows !== start);
  const change = (row: Row, more: Partial<Row>) => {
    setRows(rows.map((one) => (one.key === row.key ? { ...one, ...more } : one)));
    setFault(null);
  };
  /** All of them are saved together: a name that a colleague has given meanwhile isn't taken back. */
  const isOther = (row: Row) => {
    const now = newest?.find((one) => one.OrthoChartTabNum === row.key);
    return now !== undefined && (now.TabName !== row.TabName || now.IsHidden !== row.IsHidden);
  };
  const store = async () => {
    const wrong = rows.some(({ TabName }) => !TabName.trim())
      ? "Each tab needs a name."
      : rows.every(({ IsHidden }) => IsHidden)
        ? "At least one tab must not be hidden."
        : start.some(isOther)
          ? changedSince
          : null;
    setFault(wrong);
    if (wrong) return;
    const Items = rows.map(({ key, ...one }) => ({ ...(key > 0 && { OrthoChartTabNum: key }), ...one }));
    const saved = await save({ Body: { Known: known, Items } });
    again("OrthoChartTabs", "OrthoChartTabLinks");
    if (!saved.ok) return setFault(faultText(saved.error));
    onClose();
  };
  return (
    <Panel
      title="Ortho Chart Tabs"
      about="Saved by themselves. What a hidden tab has stays."
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isSaving} onPress={() => void store()}>
            Save
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      <EditList
        label="Ortho chart tabs"
        rows={rows}
        rowKey={({ key }) => key}
        nameOf={({ TabName }) => TabName || "new tab"}
        isQuiet={({ IsHidden }) => IsHidden}
        onOrder={(keys) => setRows(keys.flatMap((key) => rows.filter((one) => one.key === key)))}
        columns={[
          {
            id: "name",
            head: "Tab Name",
            kind: "text",
            text: ({ TabName }) => TabName,
            onSave: async (row, TabName) => {
              if (!TabName.trim()) return "It needs a name";
              change(row, { TabName: TabName.trim() });
              return null;
            },
          },
          {
            id: "hidden",
            head: "Hidden",
            width: "4.5rem",
            kind: "switch",
            isOn: ({ IsHidden }) => IsHidden,
            onChange: (row, IsHidden) => change(row, { IsHidden }),
          },
        ]}
      />
      <div>
        <Button
          icon="add"
          onPress={() =>
            setRows([
              ...rows,
              {
                key: Math.min(0, ...rows.map(({ key }) => key)) - 1,
                TabName: `Tab ${rows.length + 1}`,
                IsHidden: false,
              },
            ])
          }
        >
          Add a tab
        </Button>
      </div>
      {fault && <p role="alert">{fault}</p>}
    </Panel>
  );
}
