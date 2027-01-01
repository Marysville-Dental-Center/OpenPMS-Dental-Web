// SPDX-License-Identifier: AGPL-3.0-or-later
// Send: the list is read again, the claims are checked, and what may go goes, one batch after the other.
import { useCallback, useState } from "react";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import styles from "../Billing.module.css";
import { wordsFor } from "../parts";
import { Problems } from "./Problems";
import { batchesOf, hasProblems, namesOf, refusedOf, sentText, sortChecked } from "./send";
import type { Validated } from "./useChecks";
import { type Checks, type Chosen, type Claim, checkOf, claimName } from "./waiting";

export function useSending({
  hasClinics,
  checks,
  reread,
  validate,
  onSent,
}: {
  hasClinics: boolean;
  checks: Checks;
  /** The claims that wait now. */
  reread: () => Promise<readonly Claim[] | undefined>;
  validate: (claims: readonly Claim[]) => Promise<Validated>;
  /** These no longer wait. */
  onSent: (ClaimNums: readonly number[]) => void;
}): {
  /** What is being done now, for the button. */
  doing: "checking" | "sending" | null;
  /** What did not go, in words. It stays until it is closed. */
  wrong: string | null;
  setWrong: (wrong: string | null) => void;
  send: (chosen: Chosen) => Promise<void>;
} {
  const { save } = useSave("sendClaims", { record: "the claims" });
  const saveAsking = useSaveAsking();
  const { open } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const [doing, setDoing] = useState<"checking" | "sending" | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);

  const transmit = useCallback(
    async (claims: readonly Claim[], kept: number) => {
      setDoing("sending");
      let count = 0;
      let isToPrint = false;
      for (const batch of batchesOf(claims, { hasClinics })) {
        const ClaimNums = batch.map(({ ClaimNum }) => ClaimNum);
        const { saved, answers } = await saveAsking((Answers) =>
          save(
            { Body: { ClaimNums, Context: "SendClaims", ...(Object.keys(Answers).length > 0 && { Answers }) } },
            { screens: [{ name: "getClaimsToSend", inputs: {} }] },
          ),
        );
        if (!saved.ok) {
          if (isCancelled(saved.error)) break;
          const refused = refusedOf(saved.error, batch);
          onSent(refused.off);
          setWrong(refused.text);
          if (refused.isToCheck) await validate(batch);
          void reread();
          break;
        }
        count += batch.length;
        isToPrint ||= (answers as Record<string, string>).next_insurance_claims === "Print";
        onSent(ClaimNums);
      }
      setDoing(null);
      const nextWait = isToPrint ? " The claims of the next insurance wait here to be printed." : "";
      if (count > 0) tell({ kind: "done", text: sentText(count, kept + claims.length - count) + nextWait });
    },
    [hasClinics, save, saveAsking, onSent, validate, reread, tell],
  );

  const send = useCallback(
    async ({ claims, stopped, isAll }: Chosen) => {
      setWrong(
        stopped.length > 0
          ? `Not sent, because nobody knows yet whether it went already: ${stopped.map(claimName).join("; ")}.`
          : null,
      );
      if (claims.length === 0) return;
      const fine = claims.filter((claim) => checkOf(claim, checks)?.CanSend !== false);
      const isSure =
        !isAll ||
        (await ask({
          title: `Send ${fine.length} e-claims?`,
          text: (
            <>
              <ul className={styles.lines}>
                {namesOf(fine).map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
              {fine.length < claims.length && (
                <p>{`${claims.length - fine.length} miss something. They are checked again, and stay if it is still so.`}</p>
              )}
            </>
          ),
          yes: "Send",
        }));
      if (!isSure) return;
      setDoing("checking");
      const now = await reread();
      const wanted = new Set(claims.map(({ ClaimNum }) => ClaimNum));
      const waiting = now?.filter(({ ClaimNum }) => wanted.has(ClaimNum)) ?? claims;
      const answer = await validate(waiting);
      setDoing(null);
      if (!answer.ok) {
        setWrong(wordsFor(answer.error));
        return;
      }
      const sorted = sortChecked(waiting, answer.checks);
      const readOne = async (ClaimNum: number) => (await reread())?.find((one) => one.ClaimNum === ClaimNum);
      if (hasProblems(sorted))
        await open(
          <Problems
            claims={waiting}
            checks={answer.checks}
            reread={readOne}
            validate={validate}
            onSend={(chosen) => void transmit(chosen, waiting.length - chosen.length)}
          />,
        );
      else if (sorted.good.length > 0) await transmit(sorted.good, 0);
      else tell({ kind: "info", text: "These claims no longer wait to be sent." });
    },
    [ask, checks, open, reread, tell, transmit, validate],
  );
  return { doing, wrong, setWrong, send };
}
