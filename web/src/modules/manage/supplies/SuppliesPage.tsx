// SPDX-License-Identifier: AGPL-3.0-or-later
// Supply Inventory: supplies, orders, the stock count, procedures awaiting their materials, suppliers (docs/pages/supplies.md).
import { useRouter } from "@tanstack/react-router";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { MenuButton } from "../../../ui/Menu";
import { Failed, Loading } from "../../../ui/States";
import { Tabs } from "../../../ui/Tabs";
import { AwaitingTab } from "./AwaitingTab";
import { CountTab } from "./CountTab";
import { OrdersTab } from "./OrdersTab";
import { SuppliersTab } from "./SuppliersTab";
import styles from "./Supplies.module.css";
import { SuppliesTab } from "./SuppliesTab";
import { usePractice } from "./usePractice";
import { supplyWords } from "./words";

const addressOf = (tab: string): string => (tab === "supplies" ? "/supplies" : `/supplies?tab=${tab}`);
const withCount = (text: string, count: number | undefined) => (count ? `${text} (${count})` : text);

export function SuppliesPage() {
  const router = useRouter();
  const ask = useAsk();
  const tell = useTell();
  const practice = usePractice();
  const { missing } = useRights();
  const { mayLeave } = useSidePanel();
  const [address] = useAddress();
  const tab = address.tab ?? "supplies";
  const awaiting = useApi("listSupplyProcPendingsShown", { Query: { Limit: 0 } }).data?.data.Count;
  const { save: repair, isSaving: isRepairing } = useSave("repairSupplyStock");
  const go = (to: string) => void mayLeave().then((may) => may && router.history.push(to));
  const onTab = (next: string) => go(addressOf(next));

  const onRepair = async () => {
    const isSure = await ask({
      title: "Repair Stock from Ledger",
      text: "Put back what procedures that are no longer complete still hold, and set every supply's and lot's stock to the sum of its ledger rows?",
      yes: "Repair",
    });
    if (!isSure) return;
    const saved = await repair({});
    if (!saved.ok) {
      tell({ kind: "danger", text: supplyWords(saved.error) });
      return;
    }
    const { ProcNums, CountAwaiting, CountSupplies, CountLots } = saved.data;
    tell({
      kind: "done",
      text: `Procedures no longer complete, materials put back: ${ProcNums.length}. Awaiting Materials rows removed: ${CountAwaiting}. Supplies corrected: ${CountSupplies}. Lots corrected: ${CountLots}.`,
    });
  };

  const inside = () => {
    if (!practice.isThere) {
      if (!practice.error) return <Loading />;
      const { title, text, request } = troubleOf(practice.error);
      return (
        <Failed title={title} request={request} onRetry={practice.retry}>
          <p>{text}</p>
        </Failed>
      );
    }
    if (tab === "orders") return <OrdersTab practice={practice} />;
    if (tab === "count") return <CountTab practice={practice} />;
    if (tab === "awaiting") return <AwaitingTab practice={practice} />;
    if (tab === "suppliers") return <SuppliersTab />;
    return <SuppliesTab practice={practice} onTab={onTab} />;
  };
  return (
    <div className={styles.page}>
      <PageHead
        title="Supply Inventory"
        actions={
          <>
            <Button {...missing("EquipmentSetup")} onPress={() => go("/equipment")}>
              Equipment
            </Button>
            <Button icon="print" why="Printing isn't there yet. Use the Windows app for it.">
              Print
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                {
                  text: "Categories",
                  ...missing("DefEdit"),
                  onSelect: () => go("/setup/definitions/supply-cats"),
                },
                { text: "Inventory Setup", ...missing("Setup"), onSelect: () => go("/setup/manage/inventory") },
                {
                  text: "Default Materials of Procedure Codes",
                  ...missing("Setup"),
                  onSelect: () => go("/setup/manage/default-materials-of-procedure-codes"),
                },
                { text: "Usage Report", onSelect: () => go("/reports/supply-usage") },
                "line",
                {
                  text: isRepairing ? "Repairing" : "Repair Stock from Ledger",
                  ...missing("InventoryAdjust"),
                  onSelect: () => void onRepair(),
                },
              ]}
            >
              More for supplies
            </MenuButton>
          </>
        }
      />
      <Tabs
        label="Supply Inventory"
        now={addressOf(tab)}
        onGo={go}
        tabs={[
          { text: "Supplies", address: addressOf("supplies") },
          { text: "Orders", address: addressOf("orders") },
          { text: "Stock Count", address: addressOf("count") },
          { text: withCount("Awaiting Materials", awaiting), address: addressOf("awaiting") },
          { text: "Suppliers", address: addressOf("suppliers") },
        ]}
      />
      {inside()}
    </div>
  );
}
