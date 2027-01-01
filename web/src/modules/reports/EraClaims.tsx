// SPDX-License-Identifier: AGPL-3.0-or-later
// The claims of one ERA that the server has posted: what came of each, why a payer paid less, and the claims of the next insurance that still
// wait (the two lower lists of FormRpEraAutoProcessed).
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import type { Operations, Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { isPrefOn } from "../../app/lists";
import { useTell } from "../../app/notice";
import { usePatient } from "../../app/patient";
import { addressFor, recordAt } from "../../app/places";
import { troubleOf } from "../../app/problems";
import { isCancelled, useSaveAsking } from "../../app/questions";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { shortDate } from "../../ui/dates";
import { ChoiceField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Failed, Loading } from "../../ui/States";
import styles from "./ClaimsList.module.css";
import type { Names } from "./names";

type Claim = Schemas["EraClaim"];
type Answers = NonNullable<Operations["applyNextInsuranceClaims"]["Body"]["Answers"]>;

const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const less = (one: number, other: number): number => (Math.round(one * 100) - Math.round(other * 100)) / 100;
const types: Readonly<Record<string, string>> = {
  P: "Primary",
  S: "Secondary",
  PreAuth: "Preauth",
  Cap: "Capitation",
};

const nameText = ({ LName, FName, MiddleName, Suffix }: Schemas["EraName"]): string =>
  [
    [LName, Suffix],
    [FName, MiddleName],
  ]
    .map((words) => words.filter(Boolean).join(" "))
    .filter(Boolean)
    .join(", ");
const mark = (is: boolean): string => (is ? "X" : "");
const hasReasons = ({ Procedures }: Claim): boolean => Procedures.some(({ Adjustments }) => Adjustments.length > 0);

/** Why the server left it for a person: "CO-97 on procedure EX001". */
export const heldText = ({ IsEntered, CarcHolds, Procedures }: Claim): string =>
  IsEntered
    ? ""
    : CarcHolds.map(({ Group, Reason, SegmentIndex }) => {
        const code = Procedures.find((one) => one.SegmentIndex === SegmentIndex)?.CodeBilled;
        return `${Group}-${Reason}${code ? ` on procedure ${code}` : ""}`;
      }).join(", ");

/** What became of them. Who chose to send them learns which stayed: something is missing on those. */
export function becameText(all: number, sent: number): string {
  const count = (number: number) => (number === 1 ? "1 claim" : `${number} claims`);
  const waiting = all - sent;
  return [
    sent > 0 && `${count(sent)} of the next insurance sent`,
    waiting > 0 && `${count(waiting)} of the next insurance ${waiting === 1 ? "waits" : "wait"} to be sent`,
  ]
    .filter(Boolean)
    .join(", ");
}

const unsent = "There are no unsent claims for the procedures on the selected claim.";
const waiting = "The claims of the next insurance wait to be sent already. They are in Send Claims.";
const notReceived = "The selected claim must be received before claims of the next insurance can be sent.";
/** Why nothing can be done for the next insurance. The server looks at all of it once more. */
export function whyNotNext({ Claim: claim, UnsentClaims = [], IsEntered, MayBeEntered }: Claim): string | undefined {
  if (!claim || UnsentClaims.length === 0) return unsent;
  if (UnsentClaims.every(({ ClaimStatus }) => ClaimStatus === "W")) return waiting;
  return claim.ClaimStatus === "R" && (IsEntered || MayBeEntered) ? undefined : notReceived;
}

function columnsOf(names: Names, hasClinics: boolean): readonly Column<Claim>[] {
  const amount = (id: string, head: string, of: (claim: Claim) => number | null | undefined): Column<Claim> => ({
    id,
    head,
    width: 74,
    align: "right",
    text: (claim) => {
      const value = of(claim);
      return value === undefined || value === null ? "" : money.format(value);
    },
    sortBy: (claim) => of(claim) ?? 0,
  });
  const centered = (id: string, head: string, is: (claim: Claim) => boolean): Column<Claim> => ({
    id,
    head,
    width: 84,
    text: (claim) => mark(is(claim)),
  });
  return [
    {
      id: "received",
      head: "Recd",
      width: 142,
      text: ({ IsEntered, Claim: claim }) => (IsEntered ? "X" : claim ? "" : "No Claim Attached"),
    },
    { id: "patient", head: "Patient Name", width: 140, grow: 2, text: ({ Patient }) => nameText(Patient) },
    {
      id: "type",
      head: "Type",
      width: 84,
      text: ({ Claim: claim }) => (claim ? (types[claim.ClaimType] ?? claim.ClaimType) : ""),
    },
    {
      id: "date",
      head: "Date of Service",
      width: 112,
      text: ({ DateServiceFrom: from, DateServiceTo: to }) =>
        from && to && to > from ? `${shortDate(from)} to ${shortDate(to)}` : shortDate(from ?? to),
      sortBy: ({ DateServiceFrom }) => DateServiceFrom ?? "",
    },
    ...(hasClinics
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 90,
            text: ({ Claim: claim }: Claim) =>
              claim ? (claim.ClinicNum ? names.clinic(claim.ClinicNum) : "Unassigned") : "",
          },
        ]
      : []),
    // One that can't be read is empty, and not 0.
    amount("eraPaid", "EraPaid", ({ UnknownAmounts, Paid }) => (UnknownAmounts.includes("Paid") ? undefined : Paid)),
    amount("insEst", "InsEst", ({ Sums }) => Sums?.InsPayEst),
    amount("insPaid", "InsPaid", ({ Sums }) => Sums?.InsPayAmt),
    amount("insVar", "InsVar", ({ Sums }) => Sums && less(Sums.InsPayEst, Sums.InsPayAmt)),
    amount("writeOffEst", "W/O Est", ({ Sums }) => Sums?.WriteOffEst),
    amount("writeOff", "Write-off", ({ Sums }) => Sums?.WriteOff),
    amount("writeOffVar", "W/O Var", ({ Sums }) => Sums && less(Sums.WriteOffEst, Sums.WriteOff)),
    centered("supplemental", "Supp?", ({ IsSupplemental }) => IsSupplemental),
    centered("reasons", "ClaimAdj?", hasReasons),
    centered("more", "MoreClaims?", ({ UnsentClaims = [] }) => UnsentClaims.length > 0),
    { id: "held", head: "CARC Hold", width: 130, grow: 1, text: heldText },
  ];
}

interface Reason {
  key: string;
  number: number;
  code: string;
  group: string;
  reason: string;
  amount: string;
}
/** Each procedure with a reason has its number, and its reasons stand together. */
export const reasonsOf = ({ Procedures }: Claim): readonly Reason[] =>
  Procedures.filter(({ Adjustments }) => Adjustments.length > 0).flatMap(({ CodeBilled, Adjustments }, at) =>
    Adjustments.map(({ Group, Reason, Amount, UnknownAmounts }, index) => ({
      key: `${at} ${index}`,
      number: at + 1,
      code: CodeBilled,
      group: Group.Descript ?? Group.Code,
      reason: Reason ? (Reason.Descript ?? Reason.Code) : "",
      amount: UnknownAmounts.includes("Amount") ? "" : money.format(Amount),
    })),
  );
const reasonColumns: readonly Column<Reason>[] = [
  { id: "number", head: "Proc", width: 56, text: ({ number }) => String(number), sortBy: ({ number }) => number },
  { id: "code", head: "ProcCode", width: 84, text: ({ code }) => code },
  { id: "group", head: "Description", width: 180, grow: 1, text: ({ group }) => group },
  { id: "reason", head: "Reason", width: 260, grow: 3, isWrapped: true, text: ({ reason }) => reason },
  { id: "amount", head: "AdjAmt", width: 84, align: "right", text: ({ amount }) => amount },
];

export function EraClaims({ EtransNum, names }: { EtransNum: number; names: Names }) {
  /** An old message can have several payments. */
  const [TransactionSet, setTransactionSet] = useState<string>();
  const answer = useApi("getEraEdit", {
    Path: { EtransNum },
    Query: { Parts: ["Sums"], ...(TransactionSet && { TransactionSet }) },
  });
  const [chosen, setChosen] = useState<number | null>(null);
  const { missing } = useRights();
  const { select } = usePatient();
  const router = useRouter();
  const tell = useTell();
  const saveAsking = useSaveAsking();
  const next = useSave("applyNextInsuranceClaims");
  const era = answer.data?.data;
  if (answer.error && !era) {
    const { title, text, request } = troubleOf(answer.error);
    return (
      <Failed title={title} request={request} onRetry={() => void answer.refetch()}>
        <p>{text}</p>
      </Failed>
    );
  }
  if (!era) return <Loading>Loading the claims</Loading>;
  const claims = era.Message?.Claims ?? [];
  const claim = claims.find(({ ClpSegmentIndex }) => ClpSegmentIndex === chosen);
  const hasClinics = !isPrefOn(names.lists.Prefs, "EasyNoClinics");
  const reasons = claim ? reasonsOf(claim) : [];

  const openClaim = ({ Claim: matched }: Claim) => {
    if (!matched) return tell({ kind: "info", text: "The selected claim payment is not attached to a claim." });
    router.history.push(recordAt("claim", matched.ClaimNum) ?? "/");
  };
  const toAccount = async ({ Claim: matched }: Claim) => {
    if (!matched) return;
    await select(matched.PatNum);
    router.history.push(addressFor("account", "", matched.PatNum) ?? "/");
  };
  const sendNext = async ({ ClpSegmentIndex, Claim: matched }: Claim) => {
    if (!matched || next.isSaving) return;
    const { saved, answers } = await saveAsking<"applyNextInsuranceClaims", string>((Answers) =>
      next.save({
        Path: { EtransNum },
        Body: {
          ClpSegmentIndex,
          ClaimNum: matched.ClaimNum,
          ...(Object.keys(Answers).length > 0 && { Answers: Answers as Answers }),
        },
      }),
    );
    if (!saved.ok) {
      if (isCancelled(saved.error)) return;
      const { title, text } = troubleOf(saved.error);
      return tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    }
    void answer.refetch();
    const { ClaimNums = [], Sent = [] } = saved.data;
    const count = (some: readonly number[]) => (some.length === 1 ? "1 claim" : `${some.length} claims`);
    if (answers.next_insurance_claims === "Print")
      tell({ kind: "warning", text: `${count(ClaimNums)} of the next insurance can be printed now, in Send Claims.` });
    else if (ClaimNums.length > 0) tell({ kind: "done", text: becameText(ClaimNums.length, Sent.length) });
  };

  return (
    <>
      <Card
        title="Claims of this ERA"
        actions={
          <>
            {era.Choices.length > 1 && (
              <ChoiceField
                label="Select EOB"
                value={TransactionSet ?? era.Message?.TransactionSet ?? null}
                none="Choose one"
                choices={era.Choices.map(
                  ({ TransactionSet: value, PayeeName, TraceNumber, Amount, UnknownAmounts }) => ({
                    value,
                    text: [PayeeName, TraceNumber, UnknownAmounts.includes("Amount") ? "" : money.format(Amount)]
                      .filter(Boolean)
                      .join(", "),
                  }),
                )}
                onChange={(one) => {
                  setChosen(null);
                  setTransactionSet(one ?? undefined);
                }}
              />
            )}
            <Button
              busy={next.isSaving}
              why={claim ? whyNotNext(claim) : "Choose a claim."}
              onPress={() => claim && void sendNext(claim)}
            >
              Process Unsent Claims of the Next Insurance
            </Button>
          </>
        }
      >
        <div className={styles.claims}>
          <Grid
            label="Claims of this ERA"
            rows={claims}
            columns={columnsOf(names, hasClinics)}
            rowKey={({ ClpSegmentIndex }) => ClpSegmentIndex}
            selection="one"
            selected={new Set(claim ? [claim.ClpSegmentIndex] : [])}
            onSelect={([one]) => setChosen(one === undefined ? null : Number(one))}
            onOpen={openClaim}
            menu={([one]) =>
              one
                ? [
                    { text: "Open Claim", keys: "Enter", ...missing("ClaimView"), onSelect: () => openClaim(one) },
                    {
                      text: "Go to Account",
                      ...(one.Claim ? missing("AccountModule") : { why: "It is attached to no claim." }),
                      onSelect: () => void toAccount(one),
                    },
                    {
                      text: "Process Unsent Claims of the Next Insurance",
                      why: whyNotNext(one),
                      onSelect: () => void sendNext(one),
                    },
                  ]
                : []
            }
            startsCompact
            empty={era.Message ? "No claim is in it." : (era.ChoicesWords ?? "Choose an EOB.")}
          />
        </div>
      </Card>
      {claim && (
        <Card title="Claim Procedure Adjustments">
          {reasons.length === 0 ? (
            <p>The payer gives no reasons for this claim.</p>
          ) : (
            <div className={styles.claims}>
              <Grid
                label="Claim Procedure Adjustments"
                rows={reasons}
                columns={reasonColumns}
                rowKey={({ key }) => key}
                startsCompact
                empty=""
              />
            </div>
          )}
        </Card>
      )}
    </>
  );
}
