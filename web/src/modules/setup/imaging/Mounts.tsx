// SPDX-License-Identifier: AGPL-3.0-or-later
// Mount Definitions (FormMountDefs.cs): all layouts as small pictures, in the order in which they are offered.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { Link } from "../../../app/Link";
import { type ListRows, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { useAsk } from "../../../ui/Dialog";
import { MenuButton } from "../../../ui/Menu";
import { Nothing } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { moved } from "../EditList";
import { ListPage } from "../ListPage";
import { black, white } from "./layouts";
import styles from "./Mounts.module.css";
import { StandardTemplates } from "./StandardTemplates";

type Mount = ListRows["MountDefs"];
type Item = ListRows["MountItemDefs"];
const addressOf = (key: number) => `/setup/imaging/mounts/${key}`;

export function Mounts() {
  const { lists, error, refetch } = useLists("MountDefs", "MountItemDefs", "MountItemDefGuides");
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const { history } = useRouter();
  const erase = useSave("deleteMountDef");
  const reorder = useSave("reorderMountDefs");
  const again = useListsAgain();
  const ask = useAsk();
  const said = useSaid();
  const tell = useTell();
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const allowed = missing("Setup");
  const rows = (lists?.MountDefs ?? []).toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const keys = rows.map(({ MountDefNum }) => MountDefNum);
  const itemsOf = ({ MountDefNum }: Mount) =>
    (lists?.MountItemDefs ?? [])
      .filter((one) => one.MountDefNum === MountDefNum && !one.TextShowing)
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
  const isPhoto = (items: readonly Item[]) =>
    (lists?.MountItemDefGuides ?? []).some(
      (one) =>
        one.SlotKind !== "Radiograph" && items.some(({ MountItemDefNum }) => MountItemDefNum === one.MountItemDefNum),
    );
  const order = async (next: readonly number[]) => {
    if (next === keys) return;
    said(await reorder.save({ Body: { Items: next.map((MountDefNum, ItemOrder) => ({ MountDefNum, ItemOrder })) } }));
    again("MountDefs");
  };
  const remove = async (row: Mount) => {
    const text = `${row.Description}. The mounts of patients that were made from it stay.`;
    if (!(await ask({ title: "Delete mount?", text, yes: "Delete", isDanger: true }))) return;
    const Path = { MountDefNum: row.MountDefNum };
    try {
      const { etag } = await askApi("getMountDefWhole", { Path });
      said(await erase.save({ Path }, { etag }));
    } catch (wrong) {
      tell({ kind: "danger", text: faultText(wrong) });
    }
    again("MountDefs", "MountItemDefs", "MountItemDefGuides");
  };
  return (
    <ListPage
      title="Mount Definitions"
      where="Setup > Imaging"
      about="You can freely edit, move, or delete any of these mounts without affecting patient records."
      isReady={lists !== undefined}
      error={error}
      onRetry={refetch}
      allowed={allowed}
      onAdd={() => history.push(addressOf(0))}
      actions={
        <Button {...allowed} onPress={() => void open(<StandardTemplates key="templates" onClose={close} />)}>
          Add standard templates
        </Button>
      }
    >
      {rows.length === 0 && <Nothing>Nothing here yet.</Nothing>}
      <ul className={styles.mounts}>
        {rows.map((row, at) => {
          const items = itemsOf(row);
          return (
            <li
              key={row.MountDefNum}
              draggable={may("Setup")}
              data-over={dragged !== null && over === row.MountDefNum}
              data-dragged={dragged === row.MountDefNum}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                setDragged(row.MountDefNum);
              }}
              onDragOver={(event) => {
                if (dragged === null) return;
                event.preventDefault();
                setOver(row.MountDefNum);
              }}
              onDragEnd={() => setDragged(null)}
              onDrop={(event) => {
                event.preventDefault();
                if (dragged !== null) void order(moved(keys, keys.indexOf(dragged), at));
                setDragged(null);
              }}
            >
              <Small mount={row} items={items} />
              <div className={styles.named}>
                <span>
                  <Link to={addressOf(row.MountDefNum)}>{row.Description || "No name"}</Link>
                  <small>{`${isPhoto(items) ? "Photos" : "X-rays"}, ${items.length} ${items.length === 1 ? "place" : "places"}`}</small>
                </span>
                <MenuButton
                  icon="more"
                  iconOnly
                  iconAfter={undefined}
                  kind="subtle"
                  entries={[
                    { text: "Edit", onSelect: () => history.push(addressOf(row.MountDefNum)) },
                    {
                      text: "Move to the front by one",
                      ...allowed,
                      ...(at === 0 && { why: "It is the first" }),
                      onSelect: () => void order(moved(keys, at, at - 1)),
                    },
                    {
                      text: "Move to the back by one",
                      ...allowed,
                      ...(at === rows.length - 1 && { why: "It is the last" }),
                      onSelect: () => void order(moved(keys, at, at + 1)),
                    },
                    { text: "Delete", isDanger: true, ...allowed, onSelect: () => void remove(row) },
                  ]}
                >{`What can be done with ${row.Description || "No name"}`}</MenuButton>
              </div>
            </li>
          );
        })}
      </ul>
    </ListPage>
  );
}

/** The places with their numbers. What it says stands below it. */
function Small({ mount, items }: { mount: Mount; items: readonly Item[] }) {
  const { Width, Height } = mount;
  const line = Math.max(Width, Height) / 150;
  const color = fromArgb(mount.ColorFore ?? white) ?? "#ffffff";
  return (
    <svg
      viewBox={`0 0 ${Math.max(Width, 1)} ${Math.max(Height, 1)}`}
      className={styles.small}
      style={{ background: fromArgb(mount.ColorBack ?? black) ?? "#000000" }}
      aria-hidden="true"
    >
      {items.map((one, at) => (
        <g key={one.MountItemDefNum}>
          <rect
            x={one.Xpos}
            y={one.Ypos}
            width={one.Width}
            height={one.Height}
            fill="none"
            stroke={color}
            strokeWidth={line}
          />
          <text
            x={one.Xpos + one.Width / 2}
            y={one.Ypos + one.Height / 2}
            fill={color}
            fontSize={Math.min(one.Width, one.Height) / 2.5}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {at + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}
