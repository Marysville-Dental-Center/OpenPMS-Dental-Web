// SPDX-License-Identifier: AGPL-3.0-or-later
// Chooses a completed procedure of the patient, with what is still open on it: for Attach. One click takes it. What is left of each, by which
// credits, is the API's.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { areaShown, toothShown } from "../../../app/teeth";
import { Button, blockedText } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { showMoney, toCents } from "../../../ui/money";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Nothing } from "../../../ui/States";
import type { Lists } from "../lists";
import styles from "./adjustment.module.css";

export type Charge = Schemas["AccountCharge"];
export type Credits = "Allocated" | "All" | "None";

const filters: readonly { value: Credits; text: string; hint: string }[] = [
  { value: "Allocated", text: "Only allocated", hint: "Only allocated credits" },
  { value: "All", text: "Include all", hint: "Include all credits" },
  { value: "None", text: "Exclude all", hint: "Exclude all credits" },
];

const leftOf = (charge: Charge, credits: Credits): number =>
  credits === "None"
    ? charge.AmountOriginal
    : credits === "All"
      ? (charge.Left ?? charge.LeftAttached)
      : charge.LeftAttached;

/** Completed work of the patient. Where credits count, what has nothing left is out. */
export const choicesOf = (charges: readonly Charge[], PatNum: number, credits: Credits): readonly Charge[] =>
  charges.filter(
    (one) =>
      one.Type === "Procedure" &&
      one.PatNum === PatNum &&
      one.Procedure?.ProcStatus === "C" &&
      (credits === "None" || toCents(leftOf(one, credits)) !== 0),
  );

export function SelectProcedure({
  PatNum,
  lists,
  onChoose,
  onCancel,
}: {
  PatNum: number;
  lists: Lists;
  onChoose: (charge: Charge) => void;
  onCancel: () => void;
}) {
  const [credits, setCredits] = useState<Credits>(lists.text("RigorousAdjustments") === "2" ? "All" : "Allocated");
  const { missing } = useRights();
  const { data, error, refetch } = useApi("getAccountCharges", { Path: { PatNum }, Query: { Scope: "Patient" } });
  const trouble = error && !data ? troubleOf(error) : null;
  const rows = data && choicesOf(data.data.Charges, PatNum, credits);
  return (
    <>
      <Segments label="Credit Filter" value={credits} segments={filters} onChange={setCredits} />
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Nothing>
          {credits === "None" ? "No completed procedure." : "No completed procedure with something left."}
        </Nothing>
      ) : (
        <ul className={styles.choices} aria-label="Select Procedure">
          {rows.map((one) => {
            const code = lists.code(one.Procedure?.CodeNum);
            const { ToothNum = "", Surf = "" } = one.Procedure ?? {};
            const place =
              toothShown(ToothNum, lists.numbering) ||
              areaShown({ Surf, ToothNum, IsLingualClassV: false }, code?.TreatArea, lists);
            const why = one.Procedure?.IsOrthoLinked
              ? "Adjustments cannot be attached to a procedure that is linked to an ortho case."
              : blockedText(missing("ProcCompleteAddAdj", { day: one.Date ?? undefined }));
            return (
              <li key={one.ProcNum}>
                <button type="button" aria-disabled={why !== undefined} onClick={() => !why && onChoose(one)}>
                  <span>
                    {[shortDate(one.Date), lists.provider(one.ProvNum), code?.ProcCode, place]
                      .filter(Boolean)
                      .join(" \u00b7 ")}
                    <small>{why ?? one.Procedure?.Descript}</small>
                  </span>
                  <span className={styles.amounts}>
                    {showMoney(toCents(leftOf(one, credits)))}
                    {credits !== "None" && <small>{`of ${showMoney(toCents(one.AmountOriginal))}`}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <Button onPress={onCancel}>Cancel Attach</Button>
      </div>
    </>
  );
}
