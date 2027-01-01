// SPDX-License-Identifier: AGPL-3.0-or-later
// Overcharged Payment Plans: what a dynamic plan charged beyond the patient's share is taken back with a charge below zero. The server works
// out each amount anew.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { usePatient } from "../../app/patient";
import { addressFor } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { Grid } from "../../ui/grid/Grid";
import { MarkedBar } from "../../ui/MarkedBar";
import styles from "./ClaimsList.module.css";
import type { Line } from "./table";
import type { ListProps, Work } from "./work";

type Item = Schemas["PayPlanItem"];

const keyOf = (line: Line) => line.key;
/** So many the server takes at a time. */
const most = 100;
const items = (count: number): string => (count === 1 ? "1 item" : `${count} items`);

function List({ title, sheet, running }: ListProps) {
  const [table] = running.run?.Tables ?? [];
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const { missing } = useRights();
  const { select } = usePatient();
  const router = useRouter();
  const tell = useTell();
  const ask = useAsk();
  const { save, isSaving } = useSave("offsetOverchargedPayPlans");
  if (!table) return null;
  const cell = (line: Line, key: string) => line.cells[table.Columns.findIndex(({ Key }) => Key === key)];
  const itemOf = (line: Line): Item => ({
    PayPlanNum: Number(cell(line, "PayPlanNum")),
    LinkType: cell(line, "LinkType") === "Adjustment" ? "Adjustment" : "Procedure",
    FKey: Number(cell(line, "FKey")),
  });
  // Marks stay with the items when the report runs again, and not with the places in it.
  const nameOf = (line: Line) => Object.values(itemOf(line)).join(" ");
  const chosen = sheet.lines.filter((line) => marked.has(nameOf(line)));

  const fix = async () => {
    const isSure = await ask({
      title: "Fix?",
      text: `${items(chosen.length)} will have offsetting debits created.`,
      yes: "Fix",
    });
    if (!isSure) return;
    const all = chosen.map(itemOf);
    let [offset, left] = [0, 0];
    for (let from = 0; from < all.length; from += most) {
      const saved = await save({ Body: { Items: all.slice(from, from + most) } });
      if (!saved.ok) {
        const { title, text } = troubleOf(saved.error);
        const done = from > 0 ? `${from} of the items were done before it stopped.` : "";
        tell({ kind: "danger", text: [title, text, done].filter(Boolean).join(" ") });
        break;
      }
      offset += saved.data.Offset.length;
      left += saved.data.NotOffset.length;
    }
    if (left > 0)
      tell({
        kind: "warning",
        text: `${items(left)} got no offset: not overcharged any more, or the plan is being saved by someone else.`,
      });
    else if (offset > 0) tell({ kind: "done", text: `${items(offset)}: offset` });
    setMarked(new Set());
    running.again();
  };
  const goToAccount = async (line: Line) => {
    const PatNum = cell(line, "PatNum");
    if (typeof PatNum !== "number") return;
    await select(PatNum);
    router.history.push(addressFor("account", "", PatNum) ?? "/");
  };
  return (
    <div className={styles.both}>
      <div className={styles.list}>
        <Grid
          label={title}
          rows={sheet.lines}
          columns={sheet.columns}
          rowKey={keyOf}
          selection="many"
          hasChecks
          selected={new Set(chosen.map(keyOf))}
          onSelect={(keys) => setMarked(new Set(sheet.lines.filter(({ key }) => keys.has(key)).map(nameOf)))}
          onOpen={(line) => void goToAccount(line)}
          menu={([line, ...others]) =>
            line && others.length === 0 ? [{ text: "Go to Account", onSelect: () => void goToAccount(line) }] : []
          }
          startsCompact
          empty="No payment plan of this period has charged too much."
        />
        {chosen.length > 0 && (
          <MarkedBar count={chosen.length} onClear={() => setMarked(new Set())}>
            <Button kind="primary" busy={isSaving} {...missing("PayPlanEdit")} onPress={() => void fix()}>
              Fix
            </Button>
          </MarkedBar>
        )}
      </div>
    </div>
  );
}

export const overcharged: Work = { List };
