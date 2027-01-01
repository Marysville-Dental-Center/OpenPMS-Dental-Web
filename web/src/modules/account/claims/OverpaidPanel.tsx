// SPDX-License-Identifier: AGPL-3.0-or-later
// Pending supplemental payments of a claim: overpaid or underpaid by insurance, by procedure. To Supplemental turns them into payments once the
// money has come or gone.

import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useUnsaved } from "../../../app/panel";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import type { Lists } from "../lists";
import styles from "./Claim.module.css";
import { type Data, rowOf, statusText } from "./claim-rows";
import { wordsOf } from "./FinalizePayment";
import { OfClaim, type Opened } from "./OfClaim";
import { type Pending, pendingFault, pendingOf, stepsOf } from "./overpaid";
import { screensOf } from "./saves";

const title = "Pending Supplemental Payments";
const Context = "OverpaidUnderpaid" as const;

/** "overpaid 12.00", to tell one reading from another and to say it. */
const standsAs = ({ over, under }: Pick<Pending, "over" | "under">): string =>
  over ? `overpaid ${showMoney(over)}` : under ? `underpaid ${showMoney(under)}` : "nothing";

export const Overpaid = (given: Opened) => (
  <OfClaim title={title} {...given}>
    {(read) => <Form {...read} {...given} />}
  </OfClaim>
);

function Form({ data, lists, onClose }: { data: Data; lists: Lists; onClose: () => void }) {
  const ask = useAsk();
  const memory = useQueryClient();
  const { save: set } = useSave("setPendingSupplementalClaimProc");
  const { save: remove } = useSave("deleteClaimProc");
  /** What is typed, by the procedure. What is stored comes from the claim, so that after a save only the rest is sent. */
  const [typed, setTyped] = useState<Readonly<Record<number, { over: Cents; under: Cents }>>>({});
  /** What stood there when one began to type in a row: a save that finds something else says so first. */
  const begun = useRef(new Map<number, string>());
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const rows = pendingOf(data).map((one) => ({ ...one, ...typed[one.of.ProcNum ?? 0] }));
  const steps = stepsOf(rows);
  const isChanged = steps.length > 0 || wrong.size > 0;
  useUnsaved(isChanged);
  const screens = () => ({ screens: screensOf(memory, "getClaimEdit", "getAccountModule") });

  const failed = (error: unknown) => {
    void memory.invalidateQueries({ queryKey: ["getClaimEdit"] });
    setMessage({
      text: isInDoubt(error)
        ? "No answer came, so this row may be saved already. The list shows what is there now; look at it before you save the rest."
        : `Not everything is saved. ${wordsOf(error)}`,
      isDoubt: isInDoubt(error),
    });
    return false;
  };
  const save = async () => {
    if (isSaving) return false;
    const fault = wrong.size > 0 ? "Please fix data entry errors first." : pendingFault(rows);
    if (fault) {
      setMessage({ text: fault, isDoubt: false });
      return false;
    }
    setMessage(null);
    setSaving(true);
    try {
      // Before what stands there now is looked at, so that whoever is faster after that look is heard too.
      const versions = new Map<number, string | null>();
      for (const { is, ClaimProcNum } of steps)
        if (is === "delete")
          versions.set(ClaimProcNum, (await askApi("getClaimProc", { Path: { ClaimProcNum } })).etag);
      const now = (await askApi("getClaimEdit", { Path: { ClaimNum: data.ClaimNum } })).data;
      const isOther = (one: Pending) => {
        const was = begun.current.get(one.of.ProcNum ?? 0);
        return was !== undefined && was !== standsAs(one);
      };
      const others = pendingOf(now).filter(isOther);
      if (others.length > 0) {
        for (const one of others) begun.current.set(one.of.ProcNum ?? 0, standsAs(one));
        void memory.invalidateQueries({ queryKey: ["getClaimEdit"] });
        setMessage({
          text: `Someone else changed this meanwhile: ${others.map((one) => `${rowOf(one.of, now, lists).code} ${standsAs(one)}`).join("; ")}. What you typed still stands here; saving again puts it in place of theirs.`,
          isDoubt: false,
        });
        return false;
      }
      for (const step of steps) {
        const Path = { ClaimProcNum: step.ClaimProcNum };
        if (step.is === "delete") {
          const etag = versions.get(step.ClaimProcNum);
          const gone = await remove({ Path, Query: { Context } }, { ...(etag && { etag }), ...screens() });
          if (!gone.ok) return failed(gone.error);
        } else {
          const { is: _, ClaimProcNum: __, ...amounts } = step;
          const saved = await set({ Path, Body: { ...amounts, Context } }, screens());
          if (!saved.ok) return failed(saved.error);
        }
      }
      onClose();
      return true;
    } catch (error) {
      return failed(error);
    } finally {
      setSaving(false);
    }
  };
  const waiting = rows.flatMap(({ waits }) => waits?.ClaimProcNum ?? []);
  const toSupplemental = async () => {
    const isSure = await ask({
      title: "Change them to supplemental payments?",
      text: "All pending supplemental payments of this claim become received supplemental payments. That can only be undone by hand.",
      yes: "To Supplemental",
    });
    if (!isSure || isSaving) return;
    setMessage(null);
    setSaving(true);
    for (const ClaimProcNum of waiting) {
      const saved = await set({ Path: { ClaimProcNum }, Body: { ToSupplemental: true, Context } }, screens());
      if (!saved.ok) {
        setSaving(false);
        failed(saved.error);
        return;
      }
    }
    setSaving(false);
    onClose();
  };

  const field = (one: Pending, name: "over" | "under", label: string) => {
    const number = one.of.ProcNum ?? 0;
    const { code, description } = rowOf(one.of, data, lists);
    return (
      <td className={styles.field}>
        <MoneyField
          label={`${label}, ${code} ${description}`}
          labelHidden
          value={one[name] || null}
          onChange={(value, fault) => {
            setWrong((before) => {
              const next = new Set(before);
              if (fault === null) next.delete(`${number} ${name}`);
              else next.add(`${number} ${name}`);
              return next;
            });
            const stored = pendingOf(data).find(({ of }) => of.ProcNum === one.of.ProcNum);
            if (stored && !begun.current.has(number)) begun.current.set(number, standsAs(stored));
            if (fault === null)
              setTyped((before) => ({ ...before, [number]: { over: one.over, under: one.under, [name]: value ?? 0 } }));
          }}
        />
      </td>
    );
  };
  const sum = (name: "over" | "under") => showMoney(rows.reduce((all, one) => all + one[name], 0));
  return (
    <Panel
      title={title}
      isWide
      onClose={onClose}
      isUnsaved={isChanged}
      isSaving={isSaving}
      onSave={save}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {message.text}
          </Bar>
        )
      }
      buttons={
        <Button
          {...(isChanged ? { why: "Save first." } : waiting.length === 0 && { why: "Nothing is pending." })}
          onPress={() => void toSupplemental()}
        >
          To Supplemental
        </Button>
      }
    >
      <p className={styles.quiet}>
        What insurance is expected to take back, or to pay yet. It waits on the claim until the money comes or goes.
      </p>
      <div className={styles.scroll}>
        <table className={styles.typed}>
          <caption className="only-read">Overpaid and underpaid by procedure</caption>
          <thead>
            <tr>
              <th scope="col">Procedure</th>
              <th scope="col" className={styles.amount}>
                Ins Pay
              </th>
              <th scope="col" className={styles.amount}>
                Ins Overpaid
              </th>
              <th scope="col" className={styles.amount}>
                Ins Underpaid
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((one) => {
              const { code, description } = rowOf(one.of, data, lists);
              return (
                <tr key={one.of.ClaimProcNum}>
                  <td className={styles.named}>
                    <b>{code}</b> {description}
                    <span className={styles.state}>{statusText(one.of)}</span>
                  </td>
                  <td className={styles.amount}>{showMoney(one.insPay)}</td>
                  {field(one, "over", "Ins Overpaid")}
                  {field(one, "under", "Ins Underpaid")}
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                Totals
              </th>
              <td className={styles.amount}>{sum("over")}</td>
              <td className={styles.amount}>{sum("under")}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
}
