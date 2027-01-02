// SPDX-License-Identifier: AGPL-3.0-or-later
// What the payer says about a patient's coverage: ask, read the answer, and take lines of it over into the plan. Names, birth dates and member
// numbers stand on the page only, and never in its address or title.
import { useLocation, useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { elsewhere } from "../../../app/otherProgram";
import { addressFor } from "../../../app/places";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card, Facts, PageHead } from "../../../ui/Card";
import { useToday } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { Loading, Nothing } from "../../../ui/States";
import { AnswerOfPayer } from "../eligibility/AnswerCards";
import styles from "../eligibility/Eligibility.module.css";
import { EarlierCard, RequestCard } from "../eligibility/Requests";
import { type Coverage, coveragesOf } from "../insurance/coverages";
import { faultSentence, faultText } from "../insurance/FamilyPanel";
import { NoPatient, OnePatient, type ShownPatient, Stale } from "../OnePatient";
import { besideIn, coverageIn, planAddress } from "../plan/opened";
import { readOf } from "../plan/usePlan";
import { nameFL } from "../words";

const title = "Eligibility";
const clearinghouses = "/setup/insurance/clearinghouses";

export default function EligibilityPage({ number }: PageProps) {
  if (number)
    return (
      <OnePatient key={number} PatNum={number} title={title}>
        {(given) => <Shown {...given} />}
      </OnePatient>
    );
  return (
    <NoPatient page={title} title="No patient is selected">
      Select a patient to see what the payer says.
    </NoPatient>
  );
}

function Shown(given: ShownPatient) {
  const { answer, lists, trouble } = given;
  const { PatNum } = answer;
  const today = useToday();
  const router = useRouter();
  const search = useLocation({ select: (location) => location.searchStr });
  const coverages = useMemo(() => coveragesOf(answer, undefined, lists, today), [answer, lists, today]);
  const { PatPlanNum: wanted, isVerifying } = besideIn(search);
  const coverage = coverages.find((one) => one.PatPlanNum === wanted) ?? coverages[0];
  const here = addressFor("eligibility", "", PatNum) ?? "";
  const insurance = addressFor("patient-insurance", "", PatNum);
  const notes = trouble && <Stale trouble={trouble} />;
  if (!coverage)
    return (
      <div className={`${styles.whole} ${styles.stack}`}>
        <PageHead title={title}>{insurance && <Link to={insurance}>Insurance</Link>}</PageHead>
        {notes}
        <Card title="Insurance" icon="insurance">
          <Nothing>No insurance, so there is nobody to ask.</Nothing>
        </Card>
      </div>
    );
  return (
    <OfCoverage key={coverage.PatPlanNum} {...given} {...{ coverage, isVerifying }}>
      {notes}
      {coverages.length > 1 && (
        <ChoiceField
          label="Insurance"
          value={coverage.PatPlanNum}
          choices={coverages.map((one) => ({ value: one.PatPlanNum, text: one.title }))}
          onChange={(PatPlanNum) => router.history.replace(`${here}${coverageIn(PatPlanNum, isVerifying)}`)}
        />
      )}
    </OfCoverage>
  );
}

function OfCoverage({
  answer: { PatNum },
  patient,
  lists,
  coverage,
  isVerifying = false,
  children,
}: ShownPatient & { coverage: Coverage; isVerifying?: boolean | undefined; children: React.ReactNode }) {
  const { PatPlanNum, PlanNum, InsSubNum } = coverage;
  // After a save the coverage can be on another plan: what stands here stays until that one is read.
  const plan = useApi("getInsPlanEdit", readOf(PlanNum, { PatPlanNum, InsSubNum: null }), { keepsLast: true });
  const requests = useApi(
    "listInsPlanBenefitRequests",
    { Path: { PlanNum }, Query: { InsSubNum } },
    { keepsLast: true },
  );
  const [chosen, setChosen] = useState<number | null>(null);
  // The requests are listed by the plan. After a save that gave the subscriber a plan of their own the list is empty, and the answer stays.
  const [last, setLast] = useState<number | null>(null);
  const items = requests.data?.data.Items;
  // One of Canada opens on Transmission.
  const newest = items?.find((one) => one.Etype !== "Eligibility_CA")?.EtransNum ?? null;
  if (newest !== null && newest !== last) setLast(newest);
  const shown = chosen ?? newest ?? last;
  const edit = useApi("getEtransEdit", { Path: { EtransNum: shown ?? 0 } }, { isOn: shown !== null });
  const request = useSave("requestEligibility", {
    record: "the request",
    words: { done: "sent", again: "Try again" },
    // The payer's computer has answered with something else, and the server has kept nothing of it.
    isAnswer: (error) => error.status === 502,
  });
  const [fault, setFault] = useState<string | null>(null);

  const stored = plan.data?.data;
  const subscriber = stored?.Subscriber ? nameFL(stored.Subscriber) : "the subscriber";
  const subscriberNum = stored?.InsSub?.Subscriber ?? null;
  const isCanada = lists.region === "CA";
  const hasNobody = !Number(lists.text("ClearinghouseDefaultEligibility"));
  // The same as Save on the page of the plan.
  const off: Blocked = lists.isFamilyElsewhere && !isVerifying ? { why: elsewhere } : {};
  const planPage = planAddress(PlanNum, { PatPlanNum, isVerifying });
  const cannot: Blocked = off.why
    ? off
    : isCanada
      ? { why: "In Canada payers are asked from the Windows app." }
      : hasNobody
        ? { why: "No clearinghouse is set as default for eligibility." }
        : {};

  const send = async () => {
    setFault(null);
    const ClinicNum = lists.hasClinics ? (patient.ClinicNum ?? null) : null;
    const saved = await request.save({ Body: { PatNum, PlanNum, InsSubNum, ...(ClinicNum && { ClinicNum }) } });
    if (!saved.ok) return setFault(faultText(saved.error));
    setChosen(saved.data.EtransNum);
    void requests.refetch();
  };

  const data = shown === null ? undefined : edit.data?.data;
  const aboutNum = data?.Etrans.PatNum || subscriberNum;
  const isDependent = aboutNum !== subscriberNum;
  const listed = items?.find((one) => one.EtransNum === shown);
  const name = !isDependent
    ? subscriber
    : aboutNum === PatNum
      ? nameFL(patient)
      : listed?.PatientName
        ? nameFL(listed.PatientName)
        : "somebody else";
  const about = { isDependent, isForPatient: aboutNum === PatNum, name };
  const Ack = data?.Ack;
  const insurance = addressFor("patient-insurance", "", PatNum);
  const failed = plan.error ?? requests.error ?? (shown === null ? null : edit.error);
  const retry = () => {
    for (const one of [plan, requests, edit]) if (one.isError) void one.refetch();
  };
  return (
    <div className={`${styles.whole} ${styles.stack}`}>
      <div>
        <PageHead
          title={title}
          actions={
            <Button kind="primary" busy={request.isSaving} onPress={() => void send()} {...cannot}>
              Request benefits
            </Button>
          }
        >
          {insurance && <Link to={insurance}>Insurance</Link>}
        </PageHead>
        {children}
        {failed && (
          <Bar
            kind="warning"
            actions={
              <Button kind="subtle" onPress={retry}>
                Retry
              </Button>
            }
          >
            {`This cannot be shown now. ${faultSentence(failed)}`}
          </Bar>
        )}
        {hasNobody && !isCanada && (
          <Bar kind="info">
            {"Nobody can be asked yet. Choose a clearinghouse as default for eligibility in "}
            <Link to={clearinghouses}>Clearinghouses</Link>
            {", and give the carrier its electronic ID."}
          </Bar>
        )}
        {fault && (
          <Bar kind="danger">
            <span
              className={styles.lines}
            >{`The payer was not asked, or has given no answer that can be used.\n${fault}`}</span>
          </Bar>
        )}
      </div>
      <div className={styles.page}>
        <div className={styles.stack}>
          {shown !== null && !data && edit.isPending && <Loading />}
          {shown === null && items && (
            <Card title="Answer" icon="insurance">
              <Nothing>
                {items.length > 0
                  ? "The answers to these requests open on their own page, from the list Requests."
                  : "No payer was asked yet about this insurance."}
              </Nothing>
            </Card>
          )}
          {data && !Ack && <Bar kind="info">The payer has not answered yet. The answer comes here by itself.</Bar>}
          {data && Ack && Ack.Etype !== "BenefitResponse271" && (
            <Bar kind="warning">
              <span className={styles.lines}>{`This is no answer about benefits.\n${data.Etrans.Note ?? ""}`}</span>
            </Bar>
          )}
          {data && stored && Ack?.Etype === "BenefitResponse271" && (
            <AnswerOfPayer
              // Another answer has other lines: no tick goes over to it.
              key={Ack.EtransNum}
              {...{ PatNum, PatPlanNum, lists, about, aboutNum, off }}
              planPage={planAddress(PlanNum, { PatPlanNum, isVerifying, hasEnded: true })}
              plan={stored}
              etag={plan.data?.etag ?? null}
              readPlan={() => plan.refetch()}
              answer={data}
              ack={Ack}
            />
          )}
        </div>
        <div className={styles.stack}>
          <Card title="Insurance" icon="insurance">
            <Facts
              facts={[
                { name: "Carrier", value: stored?.Carrier?.CarrierName },
                { name: "Subscriber", value: stored?.Subscriber && subscriber },
                { name: "Subscriber ID", value: stored?.InsSub?.SubscriberID },
                { name: "Group number", value: stored?.Plan.GroupNum },
                { name: "Electronic ID", value: stored?.Carrier?.ElectID },
                { name: "Plan", value: <Link to={planPage}>Open the plan</Link> },
              ]}
            />
          </Card>
          {data && (
            <RequestCard
              key={data.Etrans.EtransNum}
              edit={data}
              name={name}
              reread={() => edit.refetch()}
              onDeleted={() => {
                setChosen(null);
                setLast(null);
                void requests.refetch();
              }}
            />
          )}
          {items && <EarlierCard items={items} shown={shown} subscriber={subscriber} onChoose={setChosen} />}
        </div>
      </div>
    </div>
  );
}
