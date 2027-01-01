// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's discount plans (FormDiscountPlans).
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { NotRead } from "../../app/NotRead";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { CheckField } from "../../ui/Field";
import type { Arrangement, Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { Key } from "../../ui/grid/select";
import { Loading } from "../../ui/States";
import { DiscountPanel } from "./DiscountPanel";
import { inOrder, type Plan } from "./discount";
import styles from "./Plans.module.css";

/** More than any practice has. */
const Limit = 1_000;

export function DiscountPlansPage() {
  const router = useRouter();
  const [address, setAddress] = useAddress();
  const withHidden = address.hidden === "1";
  const { missing } = useRights();
  const right = missing("InsPlanEdit");
  const { lists, error, refetch } = useLists("FeeScheds", "Defs");
  const answer = useApi(
    "listDiscountPlans",
    { Query: { Limit, ...(!withHidden && { IsHidden: false }) } },
    { keepsLast: true, old: { types: ["discountplan.*", "discountplansub.*"] } },
  );
  const { open, close } = useSidePanel();
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const [arrangement, setArrangement] = useState<Arrangement>({});
  const rows = useMemo(() => inOrder(answer.data?.data.Items ?? []), [answer.data]);
  const columns = useMemo(
    (): readonly Column<Plan>[] => [
      { id: "description", head: "Description", width: 173, grow: 2, text: (one) => one.Description ?? "" },
      {
        id: "schedule",
        head: "Fee Schedule",
        width: 150,
        grow: 1,
        text: (one) => lists?.FeeScheds.find(({ FeeSchedNum }) => FeeSchedNum === one.FeeSchedNum)?.Description ?? "",
      },
      {
        id: "type",
        head: "Adjustment Type",
        width: 150,
        grow: 1,
        text: (one) => lists?.Defs.find(({ DefNum }) => DefNum === one.DefNum)?.ItemName ?? "",
      },
      {
        id: "patients",
        head: "Patients",
        width: 76,
        align: "right",
        text: (one) => String(one.PatCount ?? 0),
        sortBy: (one) => one.PatCount ?? 0,
      },
      ...(withHidden
        ? [{ id: "hidden", head: "Hidden", width: 64, text: (one: Plan) => (one.IsHidden ? "Yes" : "") }]
        : []),
    ],
    [lists, withHidden],
  );
  const show = (num: number | null) =>
    lists &&
    void open(<DiscountPanel DiscountPlanNum={num} lists={lists} onClose={close} />, {
      name: `discount plan ${num ?? "new"}`,
    });
  const [chosen] = [...selected];
  const fault = answer.data ? null : (answer.error ?? error);
  return (
    <div className={styles.page}>
      <PageHead
        title="Discount Plans"
        actions={
          <>
            <Button
              {...right}
              onPress={() =>
                router.history.push(`/tools/merge/discount-plans${chosen === undefined ? "" : `?from=${chosen}`}`)
              }
            >
              Merge
            </Button>
            <Button kind="primary" icon="add" {...right} onPress={() => show(null)}>
              Add
            </Button>
          </>
        }
      >
        <CheckField
          label="Show Hidden"
          checked={withHidden}
          onChange={(next) => setAddress({ hidden: next ? "1" : undefined }, { replace: true })}
        />
      </PageHead>
      {answer.data && lists ? (
        <>
          {answer.error && (
            <Bar kind="warning" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
              The list couldn't be read again. What stands here may be old.
            </Bar>
          )}
          <div className={styles.list} aria-busy={answer.isPlaceholderData}>
            <Grid
              label="Discount Plans"
              rows={rows}
              columns={columns}
              rowKey={(one) => one.DiscountPlanNum ?? 0}
              selection="one"
              selected={selected}
              onSelect={setSelected}
              arrangement={arrangement}
              onArrange={setArrangement}
              onOpen={(one) => show(one.DiscountPlanNum ?? 0)}
              menu={([one]) =>
                one ? [{ text: "Open", keys: "Enter", onSelect: () => show(one.DiscountPlanNum ?? 0) }] : []
              }
              empty="There is no discount plan yet."
            />
          </div>
        </>
      ) : fault ? (
        <NotRead
          error={fault}
          onRetry={() => {
            refetch();
            void answer.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </div>
  );
}
