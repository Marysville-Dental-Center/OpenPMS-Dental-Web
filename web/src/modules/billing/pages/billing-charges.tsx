// SPDX-License-Identifier: AGPL-3.0-or-later
// Charges: finance and billing charges, late charges, and repeating charges, each with its run (docs/pages/billing-charges.md).

import { useEffect, useRef, useState } from "react";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { useWrongFields } from "../../../ui/wrong";
import { useAsDefault } from "../asDefault";
import styles from "../Billing.module.css";
import { Finance, useFinanceForm } from "../charges/Finance";
import * as forms from "../charges/forms";
import { Late, useLateForm } from "../charges/Late";
import { LastRun } from "../charges/parts";
import { Repeating } from "../charges/Repeating";
import { RunCard } from "../charges/RunCard";
import { isLate, nameOf, type Run, stoppedRuns } from "../charges/run";
import { startsRun, useChargeRun } from "../charges/useChargeRun";
import { useWords, type Words } from "../lists";
import { Trouble } from "../parts";
import { useAging } from "../useAging";

export default function BillingCharges() {
  const { words, error, refetch } = useWords();
  const { isKnown } = useRights();
  if (error) return <Trouble error={error} onRetry={refetch} />;
  if (!words || !isKnown) return <Loading />;
  return <Charges words={words} />;
}

type View = "finance" | "late" | "repeating";
const alertsAsked = { Query: { Kind: "NeedsPerson" as const, ForCaller: true, Limit: 1000 } };
const undoing = { record: "the charges", words: { done: "undone", again: "Undo again" } };
const noAdjustmentType = (kind: string) =>
  `No ${kind} charge adjustment type has been set. Go to Setup, Preferences, Account - General, Adjustments to fix this.`;

function Charges({ words }: { words: Words }) {
  const today = useToday();
  const ask = useAsk();
  const saveAsking = useSaveAsking();
  const { missing } = useRights();
  const [{ view: chosen, run: runInAddress }, setAddress] = useAddress();
  // Show Features: late charges in place of finance charges, and repeating charges or none (FormOpenDental.LayoutMenu).
  const overdue: View = words.isOn("ShowFeatureLateCharges") ? "late" : "finance";
  const hasRepeating = !words.isOn("EasyHideRepeatCharges");
  const view: View = chosen === "repeating" && hasRepeating ? "repeating" : overdue;
  const setupOff = missing("Setup");

  const [finance, setFinance] = useFinanceForm(words);
  const [late, setLate] = useLateForm(words);
  const lateDefaults = useAsDefault(useLists("Prefs").lists?.Prefs);
  const fields = useWrongFields();
  const [runsAging, setRunsAging] = useState(() => words.isOn("RepeatingChargesRunAging"));
  const aging = useAging(() => {}, { isOn: view !== "repeating" && !setupOff.needs });
  const charge = useChargeRun();
  const { watch, begin } = charge;

  // The run stands in the address, so that it is there again after the page was loaded anew.
  const asked = Number(runInAddress) > 0 ? Number(runInAddress) : null;
  const shown = charge.run?.RunNum ?? null;
  const watched = useRef<number | null>(null);
  useEffect(() => {
    if (asked === null || asked === shown || watched.current === asked) return;
    watched.current = asked;
    void watch(asked);
  }, [asked, shown, watch]);
  useEffect(() => {
    if (shown === null || watched.current === shown) return;
    watched.current = shown;
    setAddress({ run: String(shown) }, { replace: true });
  }, [shown, setAddress]);

  const alerts = useApi("listWorkflowAlerts", alertsAsked, { isOn: !setupOff.needs });
  const [waiting] = stoppedRuns(alerts.data?.data.Items ?? []).filter((num) => num !== shown);

  const runFinance = useSave("runFinanceCharges", startsRun).save;
  const undoFinance = useSave("undoFinanceCharges", undoing).save;
  const runLate = useSave("runLateCharges", startsRun).save;
  const undoLate = useSave("undoLateCharges", undoing).save;
  const runRepeating = useSave("runRepeatingCharges", startsRun).save;
  const [wrong, setWrong] = useState<string | null>(null);
  const mayBeLater = words.isOn("FutureTransDatesAllowed");
  const isSet = (pref: string) => !["", "0"].includes(words.pref(pref));

  const start = async () => {
    setWrong(null);
    if (view === "repeating") {
      await begin(async () => {
        const isSure = await ask({
          title: "Run the repeating charges?",
          text: `Completed procedures are added to the accounts for which a charge is due. ${forms.notKnown}`,
          yes: "Run",
          isCareful: true,
        });
        return isSure ? runRepeating({ Body: { RunAging: runsAging } }) : null;
      });
      return;
    }
    const unread = fields.refuse();
    if (unread) return setWrong(unread);
    const fault =
      view === "late" ? forms.lateFault(late, today, mayBeLater) : forms.financeFault(finance, today, mayBeLater);
    if (fault) return setWrong(fault);
    await begin(async () => {
      const isSure = await ask({
        title:
          view === "late" ? "Run Late Charges?" : `Run ${finance.kind === "Finance" ? "Finance" : "Billing"} Charges?`,
        text:
          view === "late"
            ? forms.lateText(late, words.def)
            : forms.financeText(finance, words.def, words.defs("BillingTypes").length),
        yes: "Run",
        isCareful: true,
      });
      if (!isSure) return null;
      if (view === "late") return runLate({ Body: forms.lateBody(late) });
      const { saved } = await saveAsking((Answers) =>
        runFinance({
          Body: { ...forms.financeBody(finance), ...(Object.keys(Answers).length > 0 && { Answers }) },
        }),
      );
      return saved;
    });
  };
  const undo = (kind: forms.Kind | "Late", day: string, name: string) =>
    begin(async () => {
      const isSure = await ask({
        title: `Undo all ${name} for ${shortDate(day)}?`,
        text: `${kind === "Late" ? "They are deleted." : "They are deleted, also those that were entered by hand."} One with a payment or on a payment plan stays. How many is shown only after the run.`,
        yes: "Undo",
        isDanger: true,
      });
      if (!isSure) return null;
      return kind === "Late"
        ? undoLate({ Body: { ChargeDate: day } })
        : undoFinance({ Body: { Kind: kind, ChargeDate: day } });
    });
  const undoRun = (run: Run) =>
    void undo(isLate(run) ? "Late" : (run.Kind ?? "Finance"), run.ChargeDate ?? "", nameOf(run));
  const goOn = (run: Run) =>
    void begin(async () => {
      const Body = { ContinueRunNum: run.RunNum };
      return isLate(run) ? runLate({ Body }) : runFinance({ Body });
    });

  const close = () => {
    charge.clear();
    setAddress({ run: undefined }, { replace: true });
  };

  const kind = view === "late" ? "Late" : finance.kind;
  const name = { Finance: "finance charges", Billing: "billing charges", Late: "late charges" }[kind];
  const day = forms.lastRun(words.pref, kind);
  const runOff =
    view === "repeating"
      ? missing("RepeatChargeTool")
      : setupOff.needs
        ? setupOff
        : view === "late" && !isSet("LateChargeAdjustmentType")
          ? { why: noAdjustmentType("late") }
          : view === "finance" && !isSet(`${finance.kind}ChargeAdjustmentType`)
            ? { why: noAdjustmentType(finance.kind.toLowerCase()) }
            : aging.progress
              ? { why: "Aging runs now. Wait until the balances are new." }
              : aging.wrong
                ? { why: "Aging has to be run first." }
                : {};
  return (
    <div className={`${styles.page} ${styles.long}`}>
      <PageHead
        title="Charges"
        actions={
          <Button kind="primary" busy={charge.isBusy} onPress={() => void start()} {...runOff}>
            Run
          </Button>
        }
      >
        <Segments
          label="Kind of charges"
          value={view}
          segments={[
            { value: overdue, text: overdue === "late" ? "Late Charges" : "Billing/Finance Charges" },
            ...(hasRepeating ? [{ value: "repeating" as const, text: "Repeating Charges" }] : []),
          ]}
          onChange={(next: View) => {
            setWrong(null);
            setAddress({ view: next === "repeating" ? next : undefined });
          }}
        />
      </PageHead>
      {runOff.needs && <Bar kind="info">{`You need the permission "${String(runOff.needs)}" to run these.`}</Bar>}
      {view !== "repeating" && aging.progress && <Bar kind="info">{aging.progress}</Bar>}
      {view !== "repeating" && aging.wrong && (
        <Bar
          kind="warning"
          actions={<Button onPress={() => void aging.runAgain()}>Run Aging</Button>}
        >{`There was a problem running aging. ${aging.wrong}`}</Bar>
      )}
      {waiting !== undefined && !charge.isBusy && (
        <Bar kind="warning" actions={<Button onPress={() => setAddress({ run: String(waiting) })}>Show</Button>}>
          A run of charges did not get to its end.
        </Bar>
      )}
      {(wrong ?? charge.wrong) && <Bar kind="danger">{wrong ?? charge.wrong}</Bar>}
      <RunCard charge={charge} onClose={close} onGoOn={goOn} onUndo={undoRun} />
      {view === "repeating" ? (
        <Repeating
          mayBackdate={words.pref("RepeatingChargesAllowBackdating") !== "0"}
          runsAging={runsAging}
          onRunsAging={setRunsAging}
        />
      ) : (
        <div className={styles.sides}>
          {view === "late" ? (
            <Late words={words} form={late} defaults={lateDefaults} onChange={setLate} />
          ) : (
            <Finance words={words} form={finance} onChange={setFinance} />
          )}
          <LastRun
            day={day}
            name={name}
            why={setupOff}
            isBusy={charge.isBusy}
            onUndo={() => day && void undo(kind, day, name)}
          />
        </div>
      )}
    </div>
  );
}
