// SPDX-License-Identifier: AGPL-3.0-or-later
// Money of a plan that was entered for another provider or clinic than it belongs to: whose it is, and the button that moves it. What the patient
// owes stays the same. Nobody but a person does it, after seeing what would be moved.
import { useEffect, useState } from "react";
import { ApiError } from "../../../api/client";
import { useClinicHere } from "../../../app/clinicHere";
import { useTell } from "../../../app/notice";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { useTransferSaves } from "../transfer/saves";
import { cents, currency, date } from "../words";
import { moveWords, type Standing, sharesOf, shareText } from "./standing";

export function MoveMoney({
  standing: { PayPlanNum, ToMove },
  PatNum,
  lists,
  blocked,
  onMoved,
}: {
  standing: Pick<Standing, "PayPlanNum" | "ToMove">;
  /** Who pays the plan: the transfer is entered there. */
  PatNum: number;
  lists: Lists;
  blocked: Blocked;
  onMoved: () => void;
}) {
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const here = useClinicHere();
  const rights = useRights();
  const { transfer } = useTransferSaves();
  // A preview writes nothing, so one without an answer leaves nobody in doubt.
  const { save: preview } = useSave("createIncomeTransfer", { hasOwnRule: true, isAside: true });
  const [shares, setShares] = useState<ReturnType<typeof sharesOf>>();
  const [message, setMessage] = useState<{ kind: "danger" | "warning"; text: string } | null>(null);
  const [isBusy, setBusy] = useState(false);
  const amount = cents(ToMove);
  const create = rights.missing("PaymentCreate", { day: today });
  const isAllowed = rights.isKnown && !create.needs && !create.why;

  // Whose money it is stands in the preview alone.
  useEffect(() => {
    if (amount <= 0 || !isAllowed) return;
    let isHere = true;
    void preview({ Body: { PatNum, PayPlanNum, Logic: "PayPlan", PreviewOnly: true } }).then(
      (seen) => isHere && seen.ok && setShares(sharesOf(seen.data.Splits)),
    );
    return () => {
      isHere = false;
    };
  }, [amount, isAllowed, preview, PatNum, PayPlanNum]);

  const failed = (error: unknown) =>
    setMessage(
      isInDoubt(error)
        ? { kind: "warning", text: "No answer came, so it may be moved already. Look at the plan's payments first." }
        : { kind: "danger", text: wordsOf(error) },
    );
  const move = async () => {
    if (isBusy || here === undefined) return;
    setMessage(null);
    setBusy(true);
    try {
      for (;;) {
        const seen = await preview({ Body: { PatNum, PayPlanNum, Logic: "PayPlan", PreviewOnly: true } });
        if (!seen.ok) return failed(seen.error);
        const now = sharesOf(seen.data.Splits);
        setShares(now);
        const sum = now.to.reduce((all, one) => all + one.amount, 0);
        if (sum === 0) {
          onMoved();
          return tell({ kind: "info", text: "There is nothing to move any more." });
        }
        const list = (title: string, all: typeof now.to) => (
          <>
            <strong>{title}</strong>
            <ul>
              {all.map((one) => (
                <li key={one.key}>{shareText(one, lists)}</li>
              ))}
            </ul>
          </>
        );
        const isSure = await ask({
          title: `Move ${currency(sum)}?`,
          text: (
            <>
              {list("From", now.from)}
              {list("To", now.to)}
              <p>{`On one payment of 0.00, dated ${date(today)}. What the patient owes stays the same.`}</p>
              {seen.data.Warnings.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </>
          ),
          yes: "Move",
        });
        if (!isSure) return;
        const made = await transfer({
          PatNum,
          PayPlanNum,
          Logic: "PayPlan",
          Basis: seen.data.Basis,
          ClinicNum: here,
        });
        if (made.ok) {
          tell({ kind: "done", text: `${currency(sum)} moved.` });
          return onMoved();
        }
        // Somebody has changed the account since: what would be moved now shows anew.
        if (!(made.error instanceof ApiError && made.error.code === "account_changed")) return failed(made.error);
      }
    } finally {
      setBusy(false);
    }
  };
  if (amount <= 0) return null;
  const words = moveWords(amount, shares, lists);
  const unknown = here === undefined && {
    why: "The clinic that you work in isn't known yet. It is chosen in the header.",
  };
  const off = [create, blocked, unknown || {}].find((one: Blocked) => Boolean(one.needs || one.why)) ?? {};
  return (
    <>
      <Bar
        kind="warning"
        actions={
          <Button busy={isBusy} {...off} onPress={() => void move()}>
            {words.button}
          </Button>
        }
      >
        {words.text}
      </Bar>
      {message && (
        <Bar kind={message.kind} onClose={() => setMessage(null)}>
          {message.text}
        </Bar>
      )}
    </>
  );
}
