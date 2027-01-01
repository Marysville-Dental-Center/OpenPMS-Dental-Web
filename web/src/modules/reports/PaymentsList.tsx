// SPDX-License-Identifier: AGPL-3.0-or-later
// Unfinalized Insurance Payments: partial payments are opened or deleted, and for claims that were received a payment is made.
import { useRouter } from "@tanstack/react-router";
import { ApiError, api } from "../../api/client";
import { isPrefOn } from "../../app/lists";
import { useTell } from "../../app/notice";
import { usePatient } from "../../app/patient";
import { addressFor, recordAt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { useAsk } from "../../ui/Dialog";
import { Grid } from "../../ui/grid/Grid";
import type { MenuEntries } from "../../ui/Menu";
import styles from "./ClaimsList.module.css";
import type { Line } from "./table";
import type { ListProps, Work } from "./work";

const keyOf = (line: Line) => line.key;
const batchOnly = "Please use Batch Insurance in Billing to finalize payments.";

function List({ title, sheet, running, names }: ListProps) {
  const [table] = running.run?.Tables ?? [];
  const router = useRouter();
  const { select } = usePatient();
  const { missing } = useRights();
  const tell = useTell();
  const ask = useAsk();
  const create = useSave("createClaimPaymentBatch", { record: "the insurance payment" });
  const remove = useSave("deleteClaimPayment");
  if (!table) return null;
  const cell = (line: Line, key: string): number | undefined => {
    const value = line.cells[table.Columns.findIndex(({ Key }) => Key === key)];
    return typeof value === "number" && value > 0 ? value : undefined;
  };
  const refused = (error: unknown) => {
    const { title, text } = troubleOf(error);
    tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ").replace("..", ".") });
  };
  const openPayment = (ClaimPaymentNum: number, isNew = false) =>
    router.history.push(`/insurance/payments?payment=${ClaimPaymentNum}${isNew ? "&new=1" : ""}`);
  const openClaim = (ClaimNum: number) => router.history.push(recordAt("claim", ClaimNum) ?? "/");
  const goToAccount = async (PatNum: number) => {
    await select(PatNum);
    router.history.push(addressFor("account", "", PatNum) ?? "/");
  };
  const createCheck = async (FinalizeClaimNum: number, ClinicNum: number | undefined) => {
    const saved = await create.save({
      Body: { FinalizeClaimNum, Source: "UnfinalizedInsPay", ...(ClinicNum && { ClinicNum }) },
    });
    if (!saved.ok) refused(saved.error);
    else if (saved.data.ClaimPaymentNum) openPayment(saved.data.ClaimPaymentNum, true);
  };
  const deletePayment = async (ClaimPaymentNum: number) => {
    if (
      !(await ask({
        title: "Delete this insurance check?",
        text: "Its claims are detached.",
        yes: "Delete",
        isDanger: true,
      }))
    )
      return;
    try {
      // As it is now: somebody may have finished it since the report ran.
      const { ClaimPayment } = await api("getClaimPaymentEdit", { Path: { ClaimPaymentNum } });
      const saved = await remove.save({ Path: { ClaimPaymentNum } }, { etag: ClaimPayment.ETag });
      if (!saved.ok) throw saved.error;
      tell({ kind: "done", text: "The insurance check is deleted" });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404)
        tell({ kind: "warning", text: "This claim payment has been deleted." });
      else refused(error);
    }
    running.again();
  };
  const menu = ([line]: readonly Line[]): MenuEntries => {
    if (!line) return [];
    const [payment, claim, patient] = [cell(line, "ClaimPaymentNum"), cell(line, "ClaimNum"), cell(line, "PatNum")];
    return [
      ...(payment
        ? [
            { text: "Open Payment", ...missing("InsPayCreate"), onSelect: () => openPayment(payment) },
            { text: "Delete Payment", isDanger: true, onSelect: () => void deletePayment(payment) },
          ]
        : []),
      ...(claim
        ? [
            { text: "Open Claim", ...missing("ClaimView"), onSelect: () => openClaim(claim) },
            {
              text: "Create Check",
              ...(isPrefOn(names.lists.Prefs, "ClaimPaymentBatchOnly") && { why: batchOnly }),
              ...missing("InsPayCreate"),
              onSelect: () => void createCheck(claim, cell(line, "ClinicNum")),
            },
          ]
        : []),
      ...(patient ? [{ text: "Go to Account", onSelect: () => void goToAccount(patient) }] : []),
    ];
  };
  return (
    <div className={styles.both}>
      <div className={styles.list}>
        <Grid
          label={title}
          rows={sheet.lines}
          columns={sheet.columns}
          rowKey={keyOf}
          menu={menu}
          onOpen={(line) => {
            const [payment, claim] = [cell(line, "ClaimPaymentNum"), cell(line, "ClaimNum")];
            if (payment) openPayment(payment);
            else if (claim) openClaim(claim);
          }}
          startsCompact
          empty="Every insurance payment is finished."
        />
      </div>
    </div>
  );
}

export const unfinalized: Work = { List };
