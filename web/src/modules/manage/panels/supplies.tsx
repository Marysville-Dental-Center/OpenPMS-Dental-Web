// SPDX-License-Identifier: AGPL-3.0-or-later
// Materials Used of procedures, for other pages: Materials in Edit Procedure, and what was completed just now. Of one procedure also those that were
// confirmed before, which one may change or only read (MaterialsUsedL.ShowForProcedure).
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import type { PanelProps } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { toothShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Panel } from "../../../ui/Panel";
import { Failed, Loading, Nothing } from "../../../ui/States";
import { MaterialsPanel } from "../supplies/MaterialsPanel";
import { isImplant, lotText, procText, rowsAtFirst, type Materials as Used } from "../supplies/materials";
import styles from "../supplies/Supplies.module.css";
import { usePractice } from "../supplies/usePractice";
import { numberingOf, qtyText } from "../supplies/words";

const notComplete = "Materials are recorded for complete procedures. Set the procedure complete and save it first.";

export default function Materials({ inputs: { ProcNums }, onClose }: PanelProps<"supplies">) {
  const practice = usePractice();
  const answer = useApi("getSupplyMaterials", { Query: { ProcNums: [...ProcNums] } });
  const { missing, isKnown } = useRights();
  const error = practice.error ?? (answer.data ? null : answer.error);
  const materials = answer.data?.data;
  if (!materials || !practice.isThere || !isKnown) {
    const trouble = error ? troubleOf(error) : null;
    const retry = () => {
      practice.retry();
      void answer.refetch();
    };
    return (
      <Panel title="Materials Used" onClose={onClose}>
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
            <p>{trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }
  const all = <MaterialsPanel ProcNums={ProcNums} practice={practice} onDone={() => {}} onClose={onClose} />;
  if (ProcNums.length !== 1) return all;
  const [proc] = materials.Procs;
  if (!proc || (practice.isTracking && proc.ProcStatus !== "C"))
    return (
      <Panel title="Materials Used" onClose={onClose}>
        <p>{notComplete}</p>
      </Panel>
    );
  const blocked = proc.IsAwaiting
    ? {}
    : missing("ProcCompleteEditMisc", { ...(proc.ProcDate && { day: proc.ProcDate }) });
  const why = !practice.isTracking
    ? "Stock isn't tracked. It is switched on in Setup > Manage > Inventory."
    : (blocked.why ?? (blocked.needs && `You need the permission "${String(blocked.needs)}" to change them.`));
  return why ? <Seen materials={materials} why={why} onClose={onClose} /> : all;
}

/** To read: an implant is traced by its lot, also where stock isn't tracked any more. */
function Seen({ materials, why, onClose }: { materials: Used; why: string; onClose: () => void }) {
  const { lists } = useLists("Prefs");
  const { Procs, Supplies, Lots } = materials;
  const [proc] = Procs;
  // What is written down, and not what the code expects.
  const rows = rowsAtFirst({ Lots, Procs: Procs.map((one) => ({ ...one, Defaults: [] })) });
  const numbering = numberingOf(lists?.Prefs);
  const lotOf = (number: number) => {
    const lot = Lots.find((one) => one.SupplyLotNum === number);
    return lot ? lotText(lot, proc?.ProcDate ?? null) : "";
  };
  return (
    <Panel
      title="Materials Used"
      about={proc && procText(proc, proc.ToothNum ? toothShown(proc.ToothNum, numbering) : "")}
      onClose={onClose}
      message={<Bar kind="info">{why}</Bar>}
    >
      {rows.length === 0 ? (
        <Nothing>{proc?.IsAwaiting ? "Nobody has confirmed its materials yet." : "No materials."}</Nothing>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Supply</th>
              <th scope="col" className={styles.number}>
                Qty
              </th>
              <th scope="col">Lot</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ key, SupplyNum, quantity, lot }) => (
              <tr key={key}>
                <th scope="row">
                  {Supplies.find((one) => one.SupplyNum === SupplyNum)?.Descript ?? "(deleted supply)"}
                  {isImplant(Supplies, SupplyNum) && " (implant)"}
                </th>
                <td className={styles.number}>{qtyText(quantity)}</td>
                <td>{typeof lot === "object" && "number" in lot ? lotOf(lot.number) : "no lot"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
