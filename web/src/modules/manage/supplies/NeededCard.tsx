// SPDX-License-Identifier: AGPL-3.0-or-later
// Supplies Needed: what anybody noticed as running low, in free words (FormSupplyInventory, FrmSupplyNeededEdit).

import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { otherText, useBegun } from "../../../app/begun";
import { useApi } from "../../../app/data";
import { listOf, PrintList } from "../../../app/PrintList";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Loading, Nothing, Unread } from "../../../ui/States";
import { ApartFields } from "../../../ui/wrong";
import styles from "./Supplies.module.css";
import { supplyWords } from "./words";

type Needed = Schemas["SupplyNeededShown"];

export function NeededCard() {
  const today = useToday();
  const answer = useApi("listSupplyNeededsShown", {});
  const { save: create, isSaving } = useSave("createSupplyNeeded");
  const [typed, setTyped] = useState("");
  const [trouble, setTrouble] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  useUnsaved(typed.trim() !== "");
  const add = async () => {
    const Description = typed.trim();
    if (!Description) return;
    const saved = await create({ Body: { Description, DateAdded: today } });
    await answer.refetch();
    setTrouble(saved.ok ? "" : supplyWords(saved.error));
    if (saved.ok) setTyped("");
  };
  const rows = answer.data?.data.Items;
  return (
    <Card
      title="Supplies Needed"
      actions={
        <PrintList
          iconOnly
          grid={listOf(
            ["Date Added", "Description"],
            (rows ?? []).map((one) => ({
              key: one.SupplyNeededNum ?? 0,
              cells: [shortDate(one.DateAdded), one.Description ?? ""],
            })),
          )}
          log={{ Kind: "SuppliesNeeded" }}
          title="Supplies Needed"
          isRead={rows !== undefined}
        />
      }
    >
      <p className={styles.quiet}>Anybody who notices that something runs low writes it here.</p>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {!rows && answer.error && <Unread onRetry={() => void answer.refetch()} />}
      {!rows && !answer.error && <Loading />}
      {rows?.length === 0 && <Nothing>Nothing is noted.</Nothing>}
      {rows && rows.length > 0 && (
        <ul className={styles.needed}>
          {rows.map((one) => (
            <li key={one.SupplyNeededNum}>
              {editing === one.SupplyNeededNum ? (
                <ApartFields>
                  <Edit
                    one={one}
                    onDone={() => {
                      setEditing(null);
                      void answer.refetch();
                    }}
                  />
                </ApartFields>
              ) : (
                <button type="button" onClick={() => setEditing(one.SupplyNeededNum ?? null)}>
                  <span>{shortDate(one.DateAdded).slice(0, 5)}</span>
                  {one.Description}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <form
        className={styles.add}
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <TextField
          label="What is needed?"
          labelHidden
          placeholder="What is needed?"
          value={typed}
          onChange={setTyped}
        />
        <Button type="submit" busy={isSaving} {...(!typed.trim() && { why: "Write what is needed first." })}>
          Add
        </Button>
      </form>
    </Card>
  );
}

function Edit({ one, onDone }: { one: Needed; onDone: () => void }) {
  const SupplyNeededNum = one.SupplyNeededNum ?? 0;
  const { save, isSaving } = useSave("updateSupplyNeeded");
  const { save: remove, isSaving: isDeleting } = useSave("deleteSupplyNeeded");
  const [text, setText] = useState(one.Description ?? "");
  const [added, setAdded] = useState<{ day: Day | null; fault: string | null }>({
    day: one.DateAdded ?? null,
    fault: null,
  });
  const [trouble, setTrouble] = useState("");
  // It is open, so somebody is at it.
  const { from, isOther, changes, refused } = useBegun(true, {
    Description: one.Description,
    DateAdded: one.DateAdded,
    ETag: one.ETag,
  });
  const Body = changes({ Description: text, DateAdded: added.day });
  const isChanged = Object.keys(Body).length > 0;
  useUnsaved(isChanged);
  const keep = async () => {
    if (added.fault) return;
    if (!isChanged) return onDone();
    const saved = await save({ Path: { SupplyNeededNum }, Body }, { etag: from.ETag });
    if (saved.ok) return onDone();
    refused(saved.error);
    setTrouble(supplyWords(saved.error));
  };
  const onDelete = async () => {
    const saved = await remove({ Path: { SupplyNeededNum } }, { etag: from.ETag });
    if (saved.ok) return onDone();
    refused(saved.error);
    setTrouble(supplyWords(saved.error));
  };
  return (
    <div className={styles.form}>
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      {isOther && (
        <Bar kind="warning">{otherText([shortDate(one.DateAdded), one.Description].filter(Boolean).join(", "))}</Bar>
      )}
      <DateField
        label="Date Added"
        value={added.day}
        fault={added.fault}
        onChange={(day, fault) => setAdded({ day, fault })}
      />
      <TextField label="Description" value={text} onChange={setText} />
      <div className={styles.buttons}>
        <Button kind="primary" busy={isSaving} onPress={() => void keep()}>
          Save
        </Button>
        <Button onPress={onDone}>Cancel</Button>
        <Button kind="danger" busy={isDeleting} onPress={() => void onDelete()}>
          Delete
        </Button>
      </div>
    </div>
  );
}
