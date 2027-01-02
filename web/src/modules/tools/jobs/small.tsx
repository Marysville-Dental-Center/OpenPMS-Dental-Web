// SPDX-License-Identifier: AGPL-3.0-or-later
// Three jobs of one button: Telephone Numbers (FormTelephone), Close Payment Plans (FrmPayPlansClose), Procedure Lock Tool (FormProcLockTool).
import { useState } from "react";
import { ask as read } from "../../../api/client";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { addDays, type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import styles from "../Tools.module.css";
import { useOnlyWith } from "../useCan";
import { counted, endingOf, Job, useEnding } from "./Job";

/** Where no operation counts beforehand. */
const notBefore = (what: string) => `How many ${what} can't be told before; it is said when it is done.`;

/** The completed procedures of these days that are still open. Nothing when they can't be read: then the question says so. */
async function countUnlocked(from: Day, to: Day): Promise<string | null> {
  const Limit = 1_000;
  try {
    const { data } = await read("listProcedures", {
      Query: { ProcStatuses: ["C"], ProcDateFrom: from, ProcDateTo: to, Limit },
    });
    const count = counted(data.Items.filter(({ IsLocked }) => !IsLocked).length, "completed procedure");
    return data.Next ? `more than ${count}` : count;
  } catch {
    return null;
  }
}

export function TelephoneNumbers() {
  const { missing } = useRights();
  const { ending, setEnding, clear } = useEnding();
  const { save, isSaving } = useSave("reformatPhoneNumbers");
  /** Only what is one whole number of the United States is changed: for that the page needs the server that lists it. */
  const closed = useOnlyWith("/patients/ReformatPhoneNumbers", "WholeNumbersOnly");
  const ask = useAsk();
  const run = async () => {
    const isSure = await ask({
      title: "Reformat all phone numbers?",
      text: `It changes the phone numbers of all patients, their emergency contacts and the insurance carriers. It is meant for numbers of the United States. ${notBefore("numbers change")}`,
      yes: "Reformat",
      isCareful: true,
    });
    if (!isSure) return;
    clear();
    const saved = await save({});
    setEnding(
      saved.ok
        ? {
            kind: "done",
            text: `Telephone numbers reformatted: ${counted(saved.data.Patients, "patient")}, ${counted(saved.data.EmergencyContacts, "emergency contact")}, ${counted(saved.data.Carriers, "carrier")}.`,
          }
        : endingOf(
            saved.error,
            "Open this page again to run it once more; it does no harm, as a number that has the form already stays.",
          ),
    );
  };
  return (
    <Job
      title="Telephone Numbers"
      does="Gives all phone numbers the form (###)###-####. Only what is one whole number of the United States is changed; any other number stays as it is, as one from abroad, or one with an extension or words behind it."
      blocked={missing("Setup")}
      ending={ending}
      onClose={clear}
      actions={
        <Button kind="primary" busy={isSaving} {...closed} onPress={() => void run()}>
          Reformat
        </Button>
      }
    >
      {null}
    </Job>
  );
}

export function ClosePaymentPlans() {
  const { missing } = useRights();
  const { ending, setEnding, clear } = useEnding();
  const { save } = useSave("closePaidPayPlans", { hasOwnRule: true });
  const ask = useAsk();
  const [older, setOlder] = useState(false);
  const [insurance, setInsurance] = useState(false);
  /** How many are closed so far, while it runs. */
  const [closed, setClosed] = useState<number | null>(null);
  const run = async () => {
    const isSure = await ask({
      title: "Close the payment plans that are paid off?",
      text: [
        "All dynamic payment plans that are paid off and have no future charges",
        older && "the old patient payment plans",
        insurance && "the insurance payment plans",
      ]
        .filter(Boolean)
        .join(", and ")
        .concat(`. ${notBefore("there are")}`),
      yes: "Close the plans",
      isCareful: true,
    });
    if (!isSure) return;
    clear();
    let count = 0;
    let skipped = 0;
    let after: number | null = 0;
    setClosed(0);
    try {
      // The server looks at some of them at a time.
      while (after !== null) {
        const saved: Awaited<ReturnType<typeof save>> = await save({
          Body: { OlderPlans: older, InsurancePlans: insurance, AfterPayPlanNum: after },
        });
        if (!saved.ok) {
          const { kind, text } = endingOf(
            saved.error,
            "Open this page again and run it once more: it closes those that are still open.",
          );
          setEnding({ kind, text: count > 0 ? `${counted(count, "plan")} closed before it stopped. ${text}` : text });
          return;
        }
        count += saved.data.PayPlanNums.length;
        skipped += saved.data.Skipped.length;
        setClosed(count);
        const next: number | null = saved.data.NextAfterPayPlanNum;
        after = next !== null && next > after ? next : null;
      }
      const left =
        skipped > 0
          ? ` ${counted(skipped, "plan")} could not be closed now, because something else is being saved in the account. Run it again later.`
          : "";
      setEnding({
        kind: skipped > 0 ? "warning" : "done",
        text: `${count > 0 ? `Success. ${counted(count, "plan")} closed.` : "There were no plans to close."}${left}`,
      });
    } finally {
      setClosed(null);
    }
  };
  return (
    <Job
      title="Close Payment Plans"
      does="Closes all payment plans that have been paid off and have no future charges."
      blocked={missing("Setup")}
      ending={ending}
      onClose={clear}
      actions={
        <>
          <Button kind="primary" busy={closed !== null} onPress={() => void run()}>
            Close the plans
          </Button>
          {closed !== null && <span role="status">{`${counted(closed, "plan")} closed so far`}</span>}
        </>
      }
    >
      <CheckField
        label="Include Old Payment Plans (formerly Patient Payment Plans, replaced by Dynamic Payment Plans)"
        checked={older}
        onChange={setOlder}
      />
      <CheckField label="Include Insurance Payment Plans" checked={insurance} onChange={setInsurance} />
    </Job>
  );
}

export function ProcedureLock() {
  const today = useToday();
  const { missing } = useRights();
  const { ending, setEnding, clear } = useEnding();
  const { save, isSaving } = useSave("lockProcedures");
  const ask = useAsk();
  const [isCounting, setCounting] = useState(false);
  const [from, setFrom] = useState<{ day: Day | null; fault: string | null }>({ day: addDays(today, -3), fault: null });
  const [to, setTo] = useState<{ day: Day | null; fault: string | null }>({ day: addDays(today, -1), fault: null });
  const isTurned = from.day !== null && to.day !== null && from.day > to.day;
  const isLong = from.day !== null && to.day !== null && addDays(from.day, 7) < to.day;
  const blocked =
    from.fault || to.fault || !from.day || !to.day
      ? { why: "Enter both dates first." }
      : isTurned
        ? { why: "The first date cannot be after the second one." }
        : isLong
          ? missing("SecurityAdmin")
          : {};
  const run = async () => {
    if (!from.day || !to.day) return;
    setCounting(true);
    const count = await countUnlocked(from.day, to.day);
    setCounting(false);
    const number = count ? `Not locked yet on these days: ${count}, and their group notes.` : notBefore("there are");
    const isSure = await ask({
      title: "Lock the procedures of these days?",
      text: `All completed procedures and group notes from ${shortDate(from.day)} through ${shortDate(to.day)}, but no EC or EO procedures. ${number} After that they can only be invalidated or appended to. Locking can't be taken back.`,
      yes: "Lock",
      isDanger: true,
    });
    if (!isSure) return;
    clear();
    const saved = await save({ Body: { DateFrom: from.day, DateTo: to.day } });
    setEnding(
      saved.ok
        ? {
            kind: "done",
            // The server counts those that were locked before too.
            text: `Locked now on these days: ${counted(saved.data.Locked, "procedure or group note", "procedures and group notes")}, with those that were locked before.`,
          }
        : endingOf(
            saved.error,
            "Look at a procedure of these days in the Chart. To lock the same days once more, which does no harm, open this page again.",
          ),
    );
  };
  return (
    <Job
      title="Procedure Lock Tool"
      does="Locks all completed procedures and all group notes between the two dates. What was done before or elsewhere (EC and EO) stays open."
      blocked={missing("Setup")}
      ending={ending}
      onClose={clear}
      actions={
        <Button kind="primary" busy={isSaving || isCounting} {...blocked} onPress={() => void run()}>
          Lock
        </Button>
      }
    >
      <div className={styles.filters}>
        <DateField label="From" value={from.day} onChange={(day, fault) => setFrom({ day, fault })} />
        <DateField
          label="Through"
          value={to.day}
          fault={isTurned ? "This is before the first date." : null}
          onChange={(day, fault) => setTo({ day, fault })}
        />
      </div>
      {isLong && <p className={styles.quiet}>More than 7 days need the permission Security Admin.</p>}
    </Job>
  );
}
