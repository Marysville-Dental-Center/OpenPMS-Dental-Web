// SPDX-License-Identifier: AGPL-3.0-or-later
// EOB Claim Details: all that the payer says of one claim.
import { Card, Facts } from "../../../ui/Card";
import { shortDate } from "../../../ui/dates";
import { showMoney } from "../../../ui/money";
import styles from "../Billing.module.css";
import tables from "../Tables.module.css";
import { amountText, sumOf } from "./amounts";
import { claimCalculated, codeText, datesText, type EraClaim, type EraProcedure, nameText, procedureSums } from "./era";
import lines from "./Lines.module.css";

type Adjustment = EraClaim["Adjustments"][number];

/** A table to read, with its name as the heading of its card. */
export function Table({
  label,
  heads,
  rows,
  foot,
  mayScroll = false,
}: {
  /** For those who hear the page, and who scroll it sideways with the keys. */
  label: string;
  /** Amounts stand at the right. `at`: where it stands when each row has two lines (Lines.module.css); given for each column or for none. */
  heads: readonly { text: string; isAmount?: boolean; at?: string }[];
  rows: readonly { key: string | number; cells: readonly string[]; isMarked?: boolean }[];
  foot?: readonly string[];
  /** One with many columns, beside an open panel: it is scrolled in itself. */
  mayScroll?: boolean;
}) {
  const look = (at: number) => (heads[at]?.isAmount ? tables.amount : undefined);
  return (
    <section
      className={heads[0]?.at ? `${tables.table} ${lines.lines}` : tables.table}
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: where there is little room it is scrolled sideways with the keys
      tabIndex={0}
      data-scrolls-sideways={mayScroll || undefined}
    >
      <table>
        <thead>
          <tr>
            {heads.map(({ text, at: place }, at) => (
              <th key={text} scope="col" className={look(at)} data-at={place}>
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, cells, isMarked }) => (
            <tr key={key} className={isMarked ? tables.marked : undefined}>
              {cells.map((text, at) => (
                <td key={heads[at]?.text} className={look(at)} data-at={heads[at]?.at}>
                  {text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot>
            <tr>
              {foot.map((text, at) => (
                <td key={heads[at]?.text} className={look(at)} data-at={heads[at]?.at}>
                  {text}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </section>
  );
}

const reasonOf = ({ Group, Reason }: Adjustment): string =>
  [Group, Reason].flatMap((one) => (one ? [codeText(one)] : [])).join("; ");

const Adjustments = ({ all, label }: { all: readonly Adjustment[]; label: string }) =>
  all.length === 0 ? (
    <p className={styles.quiet}>None Reported</p>
  ) : (
    <Table
      label={label}
      heads={[{ text: "Reason" }, { text: "AdjAmt", isAmount: true }]}
      rows={all.map((one, at) => ({ key: at, cells: [reasonOf(one), amountText(one, "Amount")] }))}
      foot={["Total", showMoney(sumOf(all, "Amount"))]}
    />
  );

export function EraClaimDetails({ claim }: { claim: EraClaim }) {
  const { Adjudication, Supplemental, Procedures } = claim;
  return (
    <div className={styles.stack}>
      <Card title="EOB Claim Details" level={3}>
        <Facts
          facts={[
            { name: "Patient", value: nameText(claim.Patient) },
            { name: "Subscriber", value: nameText(claim.Subscriber) },
            { name: "Subscriber ID", value: claim.Subscriber.SubscriberId || claim.Patient.SubscriberId },
            { name: "Provider NPI", value: claim.ProviderNpi },
            { name: "Date of service", value: datesText(claim) },
            { name: "Payer received", value: shortDate(claim.DatePayerReceived) },
            { name: "Claim Identifier", value: claim.ControlNumber },
            { name: "Payor Control#", value: claim.PayerControlNumber },
            { name: "Status", value: codeText(claim.Status) },
            { name: "Claim Fee", value: amountText(claim, "Fee") },
            { name: "Patient Resp", value: amountText(claim, "PatientResponsibility") },
            { name: "Ins Paid", value: amountText(claim, claim.IsPreauth ? "PreauthEstimate" : "Paid") },
            { name: "Ins Paid Calc", value: showMoney(claimCalculated(claim)) },
          ]}
        />
      </Card>
      <Card title="Claim Adjustments" level={3}>
        <Adjustments all={claim.Adjustments} label="Adjustments of the claim" />
      </Card>
      {Procedures.map((procedure) => (
        <ProcedureDetails key={procedure.SegmentIndex} of={procedure} />
      ))}
      <Card title="Adjudication Info" level={3}>
        {Adjudication.length === 0 ? (
          <p className={styles.quiet}>None Reported</p>
        ) : (
          <Facts facts={Adjudication.map(({ Name, Value }) => ({ name: Name, value: Value }))} />
        )}
      </Card>
      <Card title="Supplemental Info" level={3}>
        {Supplemental.length === 0 ? (
          <p className={styles.quiet}>None Reported</p>
        ) : (
          <Facts facts={Supplemental.map((one) => ({ name: one.Name, value: amountText(one, "Amount") }))} />
        )}
      </Card>
    </div>
  );
}

/** How the fee of one procedure becomes what the payer pays. */
function ProcedureDetails({ of }: { of: EraProcedure }) {
  const { patient, contract, payer, other, calculated } = procedureSums(of);
  return (
    <Card title={`Procedure ${of.CodeAdjudicated || of.CodeBilled}`} level={3}>
      <Facts
        facts={[
          { name: "Date of service", value: datesText(of) },
          { name: "Proc Submitted", value: of.CodeBilled },
          { name: "Proc Fee", value: amountText(of, "Fee") },
          { name: "Patient Resp Sum", value: showMoney(patient) },
          { name: "Contractual Oblig. Sum", value: showMoney(contract) },
          { name: "Payor Reduction Sum", value: showMoney(payer) },
          { name: "Other Adjustment Sum", value: showMoney(other) },
          { name: "Ins Paid Calc", value: showMoney(calculated) },
          { name: "Ins Paid", value: amountText(of, "Paid") },
          { name: "Remarks", value: of.Remarks.map(codeText).join("\n") },
          ...of.Supplemental.map((one) => ({ name: one.Name, value: amountText(one, "Amount") })),
        ]}
      />
      <Adjustments
        all={of.Adjustments}
        label={`Adjustments of ${of.CodeAdjudicated || of.CodeBilled}, ${of.SegmentIndex}`}
      />
    </Card>
  );
}
