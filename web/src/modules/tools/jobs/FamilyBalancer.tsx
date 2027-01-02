// SPDX-License-Identifier: AGPL-3.0-or-later
// Family Balancer: income transfers, recreated splits and insurance overpayments for all families (FormFamilyBalancer). The server does it; the
// page starts one tool at a time and follows it.
import { useState } from "react";
import { ask as readNow } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { keep } from "../../../app/exports";
import { defsOf, isPrefOn, type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Meter } from "../../../ui/Mark";
import { Loading } from "../../../ui/States";
import { ifRead } from "../../../ui/wrong";
import styles from "../Tools.module.css";
import { ToolsFrame, Trouble } from "../ToolsFrame";
import { AutomationPanel } from "./AutomationPanel";
import { useBackupBefore } from "./backup";
import {
  type Draft,
  deletes,
  faultOf,
  isGoing,
  previewText,
  type Request,
  type Run,
  requestOf,
  stateText,
} from "./balancer";
import { counted, Ended, endingOf, useEnding } from "./Job";
import { runIn, useFollow } from "./useFollow";
import { useMayDelete } from "./useMayDelete";

const title = "Family Balancer";
const read = async (RunNum: number, signal: AbortSignal) =>
  (await readNow("getBillingChargeRun", { Path: { RunNum } }, { background: true, signal })).data;

export function FamilyBalancer() {
  const { missing } = useRights();
  const blocked = missing("SecurityAdmin");
  const { lists, error, refetch } = useLists("Defs", "Prefs");
  if (blocked.needs || blocked.why) return <ToolsFrame title={title} blocked={blocked} />;
  if (lists) return <Balancer lists={lists} />;
  return <ToolsFrame title={title}>{error ? <Trouble error={error} onRetry={refetch} /> : <Loading />}</ToolsFrame>;
}

const words: Readonly<Record<Request["Tool"], string>> = {
  IncomeTransferRigorous: "Rigorous",
  IncomeTransferFifo: "FIFO",
  RecreateSplits: "Recreate",
  InsuranceOverpayments: "Overpay",
};

function Balancer({ lists }: { lists: Lists<"Defs" | "Prefs"> }) {
  const today = useToday();
  const [{ run: inAddress, patient }, setAddress] = useAddress();
  const PatNum = runIn(patient);
  const { run, error, again } = useFollow(runIn(inAddress), read, isGoing);
  const { missing } = useRights();
  const { ending, setEnding, clear } = useEnding();
  const { save } = useSave("runFamilyBalancer");
  // It does nothing, so one without an answer leaves nobody in doubt.
  const { save: preview } = useSave("runFamilyBalancer", { hasOwnRule: true });
  const mayDelete = useMayDelete();
  const cancel = useSave("cancelWorkflowRun");
  const ask = useAsk();
  const before = useBackupBefore();
  const { open, close } = useSidePanel();
  const [isStarting, setStarting] = useState(false);
  const [draft, setDraft] = useState<Draft>({
    transferDate: today,
    asOf: today,
    deletes: false,
    changedSince: null,
    recreateAsOf: today,
    recreateDeletes: false,
    payDate: today,
    payType: null,
  });
  const set = (change: Partial<Draft>) => setDraft((now) => ({ ...now, ...change }));
  const isRunning = run !== null && isGoing(run);

  /** All that the window asks before a tool begins, one after the other. */
  const mayBegin = async (Tool: Request["Tool"]): Promise<boolean> => {
    const isTransfer = Tool === "IncomeTransferFifo" || Tool === "IncomeTransferRigorous";
    const about = [
      isTransfer &&
        isPrefOn(lists.Prefs, "FamilyBalancerEnabled") &&
        "Income Transfer is configured to run automatically.",
      isTransfer &&
        (draft.asOf ?? "") < (draft.transferDate ?? "") &&
        "Strange behavior may occur if this tool is run multiple times while the As of Date predates the Income Transfer Date.",
      deletes(Tool, draft) && "Transfers are deleted first, as Delete All Transfers is ticked.",
      Tool === "InsuranceOverpayments" ? "This process cannot be undone." : "This process can take a long time.",
    ].filter(Boolean);
    const question = {
      title: `Start ${words[Tool]} for ${PatNum ? `the family of #${PatNum}` : draft.changedSince && isTransfer ? "the families that were changed" : "every family"}?`,
      text: about.join(" "),
      yes: `Start ${words[Tool]}`,
    };
    if (!deletes(Tool, draft)) return ask({ ...question, isDanger: true });
    const seen = await preview({ Body: { ...requestOf(Tool, draft, PatNum), PreviewOnly: true } });
    if (!seen.ok) {
      setEnding(endingOf(seen.error, "Nothing was started."));
      return false;
    }
    const text = ["TransfersToDelete" in seen.data && previewText(seen.data), question.text].filter(Boolean).join(" ");
    const decided = await before("FamilyBalancer", { ...question, text });
    if (decided.is === "failed") setEnding(endingOf(decided.error, "Nothing was started."));
    return decided.is === "yes";
  };
  const start = async (Tool: Request["Tool"]) => {
    setStarting(true);
    clear();
    try {
      if (!(await mayBegin(Tool))) return;
      const saved = await save({ Body: requestOf(Tool, draft, PatNum) });
      if (saved.ok) "RunNum" in saved.data && setAddress({ run: String(saved.data.RunNum) }, { replace: true });
      else
        setEnding(
          endingOf(
            saved.error,
            "It may be running now. Look at the runs in the Windows app, in Workflow, before you start again.",
          ),
        );
    } finally {
      setStarting(false);
    }
  };
  const stop = async () => {
    if (!run) return;
    const saved = await cancel.save({ Path: { RunNum: run.RunNum } });
    if (!saved.ok) setEnding(endingOf(saved.error, "The next look shows whether it stopped."));
  };
  const tool = (
    Tool: Request["Tool"],
    more: { needs?: string | readonly string[] | undefined; why?: string | undefined } = {},
  ) => {
    const fault = faultOf(Tool, draft, today);
    return (
      <Button
        busy={isStarting}
        {...(isRunning ? { why: "Another tool is running." } : fault ? { why: fault } : more)}
        onPress={() => void start(Tool)}
      >
        {`Start ${words[Tool]}`}
      </Button>
    );
  };
  const mayPay = missing("PaymentCreate", { day: draft.transferDate ?? undefined });
  return (
    <ToolsFrame
      title={PatNum ? `${title}, the family of #${PatNum}` : title}
      actions={
        !PatNum && (
          <Button
            {...missing("Setup")}
            onPress={() => void open(<AutomationPanel onClose={close} />, { name: "family balancer automation" })}
          >
            Configure Automation
          </Button>
        )
      }
    >
      <Ended ending={ending} onClose={clear} />
      {error !== null && <Trouble error={error} onRetry={again} />}
      {!mayDelete && <p>Delete All Transfers comes with a later version of the server.</p>}
      {run && <Progress run={run} isStopping={cancel.isSaving} onStop={() => void stop()} />}
      <Card title="Income Transfers">
        <div className={styles.stack}>
          <p>
            Allocates all payments to the members of each family, as after a conversion from another software. Payments
            stay unallocated where the family has a credit. Rigorous allocates according to Line-Item Accounting
            standards, FIFO on a first in, first out basis without regard for provider or patient.
          </p>
          <div className={styles.filters}>
            <DateField
              label="Income Transfer Date"
              hint="On all new payments and splits"
              value={draft.transferDate}
              onChange={ifRead((transferDate) => set({ transferDate }))}
            />
            <DateField
              label="As of Date"
              hint="Later entries are ignored"
              value={draft.asOf}
              onChange={ifRead((asOf) => set({ asOf }))}
            />
            {!PatNum && (
              <DateField
                label="Changed Since Date"
                hint="Empty: every family. Not for conversions"
                value={draft.changedSince}
                onChange={ifRead((changedSince) => set({ changedSince }))}
              />
            )}
          </div>
          <CheckField
            label="Delete All Transfers, regardless of date, but only with no payment type and an amount of 0"
            checked={draft.deletes}
            readOnly={!mayDelete}
            onChange={(next) => set({ deletes: next })}
          />
          <div className={styles.filters}>
            {tool("IncomeTransferRigorous", mayPay)}
            {tool("IncomeTransferFifo", mayPay)}
          </div>
        </div>
      </Card>
      <Card title="Recreate Splits">
        <div className={styles.stack}>
          <p>
            Makes all payment splits anew that are no income transfers, each linked to its production. The dates and
            amounts of the payments stay. What has no production left goes to unearned.
          </p>
          <div className={styles.filters}>
            <DateField
              label="As of Date of the splits"
              hint="Later entries are ignored"
              value={draft.recreateAsOf}
              onChange={ifRead((recreateAsOf) => set({ recreateAsOf }))}
            />
          </div>
          <CheckField
            label="Delete All Transfers, regardless of payment date or payment type"
            checked={draft.recreateDeletes}
            readOnly={!mayDelete}
            onChange={(recreateDeletes) => set({ recreateDeletes })}
          />
          <div className={styles.filters}>{tool("RecreateSplits")}</div>
        </div>
      </Card>
      <Card title="Insurance Overpayments">
        <div className={styles.stack}>
          <p>
            Turns all insurance overpayments into patient payments, of all claims. The claims leave the report of
            overpaid claims, and the new payments go to unearned.
          </p>
          <div className={styles.filters}>
            <DateField
              label="Pay Date"
              hint="On all new payments and splits"
              value={draft.payDate}
              onChange={ifRead((payDate) => set({ payDate }))}
            />
            <ChoiceField
              label="Pay Type"
              none="Choose"
              value={draft.payType}
              choices={defsOf(lists.Defs, "PaymentTypes").map(({ DefNum, ItemName }) => ({
                value: DefNum,
                text: ItemName,
              }))}
              onChange={(payType) => set({ payType })}
            />
            {tool("InsuranceOverpayments")}
          </div>
        </div>
      </Card>
    </ToolsFrame>
  );
}

function Progress({ run, isStopping, onStop }: { run: Run; isStopping: boolean; onStop: () => void }) {
  const tell = useTell();
  const { State, Done, Total, Output = [], PaymentsMade = 0, Waiting, Message, Tool } = run;
  const isOn = isGoing(run);
  const log = () => {
    keep(`FamilyBalancerOutput_${run.RunNum}.txt`, Output.map((line) => `${line}\r\n`).join(""), "text/plain");
    tell({
      kind: "done",
      text: "The file is on this computer now. It can hold patients' data: delete it when you are done.",
    });
  };
  return (
    <Card
      title={`${Tool ? words[Tool] : title}: ${stateText[State]}`}
      actions={
        <>
          {isOn && (
            <Button busy={isStopping} onPress={onStop}>
              Stop
            </Button>
          )}
          <Button why={Output.length === 0 ? "No Output content to log." : undefined} onPress={log}>
            Log
          </Button>
        </>
      }
    >
      <div className={styles.stack}>
        <Meter label="Families gone through" text={`${Done} / ${Total}`} value={Done} max={Math.max(Total, 1)} />
        <p role="status">
          {[
            State === "Queued" && Waiting
              ? `It waits for ${Waiting}.`
              : `${Done} / ${counted(Total, "family", "families")}.`,
            `${counted(PaymentsMade, "New Payment")}.`,
            isOn && "The server goes on by itself, also when this page is closed.",
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
        {Message && !isOn && <Bar kind={State === "Succeeded" ? "done" : "warning"}>{Message}</Bar>}
        {Output.length > 0 && (
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it is scrolled by key
          <section aria-label="Output" className={styles.output} tabIndex={0}>
            {Output.slice(-1_000).join("\n")}
          </section>
        )}
      </div>
    </Card>
  );
}
