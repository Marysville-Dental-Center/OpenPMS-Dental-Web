// SPDX-License-Identifier: AGPL-3.0-or-later
// Edit Allowed Amt, in Edit Claim Procedure: the fee of this procedure in the fee schedule that says what the carrier allows. It counts for
// every patient with this schedule, and it is saved by itself.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, toDollars } from "../../../ui/money";
import type { Lists } from "../lists";
import { cents } from "../words";
import styles from "./Claim.module.css";
import { allowedSchedule, type FeeSchedule, type Window } from "./claim-procedure";
import { wordsOf } from "./FinalizePayment";

interface Found {
  /** 0: this code has none there yet. */
  FeeNum: number;
  etag: string | undefined;
  amount: Cents | null;
}

export function AllowedAmount({
  window,
  schedules,
  lists,
}: {
  window: Window;
  schedules: readonly FeeSchedule[];
  lists: Lists;
}) {
  const memory = useQueryClient();
  const rights = useRights();
  const named = { record: "the allowed amount" };
  const { save: note } = useSave("logFeeWindowOpened", named);
  const { save: create } = useSave("createFee", named);
  const { save: update } = useSave("updateFee", named);
  const { save: remove } = useSave("deleteFee", named);
  const [found, setFound] = useState<Found | null>(null);
  const [amount, setAmount] = useState<Cents | null>(null);
  const [isWrong, setWrong] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const which = allowedSchedule(window, schedules, lists);
  const { schedule } = which;
  const { CodeNum, ClinicNum, ProvNum } = window.Procedure ?? {};
  const needed = [
    rights.missing("FeeSchedEdit"),
    which.needsSetup ? rights.missing("Setup") : {},
    ProvNum && !schedule?.IsGlobal ? rights.missing("ProviderFeeEdit") : {},
  ];
  const off = which.why ? { why: which.why } : (needed.find((one) => one.needs || one.why) ?? {});

  const open = async () => {
    if (!schedule || !CodeNum || isBusy) return;
    setBusy(true);
    setMessage(null);
    try {
      // The audit trail says that somebody opened it here, and the answer which fee applies.
      const Body = { CodeNum, FeeSched: schedule.FeeSchedNum, ClinicNum: ClinicNum ?? 0, ProvNum: ProvNum ?? 0 };
      const opened = await note({ Body });
      if (!opened.ok) throw opened.error;
      const { FeeNum } = opened.data;
      const fee = FeeNum ? await askApi("getFee", { Path: { FeeNum } }) : undefined;
      const stored = fee ? cents(fee.data.Amount) : null;
      setFound({ FeeNum, etag: fee?.etag ?? undefined, amount: stored });
      setAmount(stored);
    } catch (error) {
      setMessage(wordsOf(error));
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setFound(null);
    setMessage(null);
    setWrong(false);
  };
  /** Emptied, the fee is taken out of the schedule. */
  const send = ({ FeeNum, etag }: Found) => {
    const options = etag ? { etag } : {};
    if (FeeNum && amount === null) return remove({ Path: { FeeNum } }, options);
    const Amount = toDollars(amount ?? 0);
    if (FeeNum) return update({ Path: { FeeNum }, Body: { Amount } }, options);
    const isOfAll = schedule?.IsGlobal;
    const of = {
      FeeSched: schedule?.FeeSchedNum ?? null,
      CodeNum: CodeNum ?? null,
      ClinicNum: isOfAll ? null : ClinicNum || null,
      ProvNum: isOfAll ? null : ProvNum || null,
    };
    return create({ Body: { ...of, Amount } });
  };
  const save = async () => {
    if (!found || isBusy) return;
    if (isWrong) return setMessage("Please fix data entry error first.");
    if (amount === found.amount) return close();
    setBusy(true);
    setMessage(null);
    const saved = await send(found);
    setBusy(false);
    if (!saved.ok)
      return setMessage(
        isInDoubt(saved.error)
          ? "No answer came, so the amount may be saved already. Press Save again: it is saved only once."
          : wordsOf(saved.error),
      );
    close();
    // The estimate goes by it.
    for (const name of ["getClaimProcEditData", "previewClaimEstimates"])
      void memory.invalidateQueries({ queryKey: [name] });
  };

  return (
    <>
      <div className={styles.buttons}>
        <Button busy={isBusy && !found} onPress={() => void open()} {...off}>
          Edit Allowed Amt
        </Button>
      </div>
      {message && !found && <Bar kind="danger">{message}</Bar>}
      {found && (
        <Dialog
          title="Edit Allowed Amt"
          onClose={close}
          buttons={
            <>
              <Button onPress={close}>Cancel</Button>
              <Button kind="primary" busy={isBusy} onPress={() => void save()}>
                Save
              </Button>
            </>
          }
        >
          <p>{`The fee of this procedure code in ${schedule?.Description}, for every patient with this schedule.`}</p>
          {message && <Bar kind="danger">{message}</Bar>}
          <MoneyField
            label="Fee"
            value={amount}
            hint={found.FeeNum ? "Emptied, it is taken out of the schedule." : "There is none in the schedule yet."}
            onChange={(value, fault) => {
              setWrong(fault !== null);
              if (fault === null) setAmount(value);
            }}
          />
        </Dialog>
      )}
    </>
  );
}
