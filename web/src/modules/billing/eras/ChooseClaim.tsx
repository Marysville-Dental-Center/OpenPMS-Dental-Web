// SPDX-License-Identifier: AGPL-3.0-or-later
// Which claim of the practice a claim of the ERA is for, when it isn't found by itself.
import { useState } from "react";
import { useApi } from "../../../app/data";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel } from "../../../app/panel";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { Mark } from "../../../ui/Mark";
import { showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { Trouble } from "../parts";
import tables from "../Tables.module.css";
import { amountText } from "./amounts";
import { type Choice, doubtsOf, likelyOf, linesOf, titleOf } from "./choice";
import { Table } from "./EraClaimDetails";
import { datesText, type EraClaim, nameText } from "./era";

const statuses: Record<string, string> = {
  U: "Unsent",
  H: "Hold Until Pri Received",
  W: "Waiting to Send",
  P: "Probably Sent",
  S: "Sent - Verified",
  R: "Received",
  I: "Hold for In Process",
};

export function ChooseClaim({
  EtransNum,
  TransactionSet,
  claim,
  onChosen,
}: {
  EtransNum: number;
  TransactionSet: string | undefined;
  claim: EraClaim;
  onChosen: (ClaimNum: number) => void;
}) {
  const { close } = useSidePanel();
  const ask = useAsk();
  const [PatNum, setPatNum] = useState<number | undefined>();
  const answer = useApi("getEraClaimChoices", {
    Path: { EtransNum },
    Query: {
      ClpSegmentIndex: claim.ClpSegmentIndex,
      ...(TransactionSet && { TransactionSet }),
      ...(PatNum && { PatNum }),
    },
  });
  const choices = answer.data?.data;
  const [marked, setMarked] = useState<number | null>(null);
  const chosenNum = marked ?? likelyOf(choices?.Claims ?? []);
  const chosen = choices?.Claims.find(({ ClaimNum }) => ClaimNum === chosenNum);
  const [wrong, setWrong] = useState<string | null>(null);
  const take = async () => {
    if (!chosen) return setWrong("You must select a claim.");
    setWrong(null);
    for (const text of doubtsOf(claim, chosen)) {
      const isSure = await ask({
        title: "Is this the claim?",
        text: <span className={styles.words}>{text}</span>,
        yes: "Continue",
        isCareful: true,
      });
      if (!isSure) return;
    }
    close();
    onChosen(chosen.ClaimNum);
  };
  return (
    <Panel
      title={titleOf(claim)}
      about={[nameText(claim.Patient), datesText(claim), amountText(claim, "Fee")].filter(Boolean).join(" · ")}
      isWide
      onClose={close}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        <Button kind="primary" onPress={() => void take()}>
          Match this claim
        </Button>
      }
    >
      <div className={styles.stack}>
        <PatientField
          label="Patient"
          value={PatNum ?? choices?.PatNum ?? null}
          none={[claim.Patient.LName, claim.Patient.FName].filter(Boolean).join(", ")}
          onChange={(next) => {
            if (next === null) return;
            setPatNum(next);
            setMarked(null);
          }}
        />
        {answer.error && !choices ? (
          <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
        ) : !choices ? (
          <Loading>Loading the claims</Loading>
        ) : choices.PatNum === null ? (
          <p>No patient, or more than one, has this name. Look for the patient above.</p>
        ) : (
          <Claims claims={choices.Claims} chosen={chosenNum} onChoose={setMarked} />
        )}
        {chosen && <Lines claim={claim} choice={chosen} />}
      </div>
    </Panel>
  );
}

function Claims({
  claims,
  chosen,
  onChoose,
}: {
  claims: readonly Choice[];
  chosen: number | null;
  onChoose: (ClaimNum: number) => void;
}) {
  if (claims.length === 0) return <p>This patient has no claims.</p>;
  return (
    <fieldset className={tables.choices}>
      <legend>Claims of the patient</legend>
      {claims.map((one) => (
        <label key={one.ClaimNum}>
          <input type="radio" name="claim" checked={one.ClaimNum === chosen} onChange={() => onChoose(one.ClaimNum)} />
          <span>{shortDate(one.DateService)}</span>
          <span>{one.CarrierName}</span>
          <span>{statuses[one.ClaimStatus] ?? one.ClaimStatus}</span>
          <span className={tables.amount}>{showMoney(toCents(one.ClaimFee))}</span>
          <span>{one.IsLikely && <Mark kind="good">Likely</Mark>}</span>
        </label>
      ))}
    </fieldset>
  );
}

const Lines = ({ claim, choice }: { claim: EraClaim; choice: Choice }) => (
  <Card title="Procedures of both" level={3} isFlush>
    <Table
      label="The claim beside the payer's"
      heads={[
        { text: "ProcCode" },
        { text: "ProcFee", isAmount: true },
        { text: "ProcStatus" },
        { text: "Match" },
        { text: "EraCode" },
        { text: "EraFee", isAmount: true },
      ]}
      rows={linesOf(claim, choice).map(({ code, fee, status, isMatch, eraCode, eraFee }, at) => ({
        key: at,
        cells: [code, fee, status, isMatch ? "Yes" : "No", eraCode, eraFee],
      }))}
    />
  </Card>
);
