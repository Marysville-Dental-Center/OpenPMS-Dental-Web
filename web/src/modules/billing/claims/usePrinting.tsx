// SPDX-License-Identifier: AGPL-3.0-or-later
// Claims on paper: whether the payer may have them already is asked first; once they are printed they are marked as sent.
import { useCallback, useState } from "react";
import { ask as askApi, mostClaims } from "../../../api/client";
import { useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { isInDoubt, useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { AskedPaper } from "../AskedPaper";
import styles from "../Billing.module.css";
import { wordsFor } from "../parts";
import { countText, type Left, notMarked, type Warned, warnedOf } from "./print";
import { type Chosen, type Claim, claimName, isOpen } from "./waiting";

const notYet = "Nobody answered what was asked, so it is not marked yet.";

export function usePrinting({
  reread,
  onPrinted,
  setWrong,
}: {
  /** The claims that wait now. */
  reread: () => Promise<readonly Claim[] | undefined>;
  /** These are no longer selected: they are marked as sent, or the person doesn't print them. */
  onPrinted: (ClaimNums: readonly number[]) => void;
  setWrong: (wrong: string | null) => void;
}): { isLooking: boolean; print: (chosen: Chosen) => Promise<void>; preview: (claim: Claim) => Promise<void> } {
  const { open } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const zoned = useInPractice();
  const saveAsking = useSaveAsking();
  const { save } = useSave("markClaimsPrinted");
  const { save: logForm } = useSave("logClaimFormOutput");
  const [isLooking, setLooking] = useState(false);

  const warned = useCallback(
    async (claims: readonly Claim[]): Promise<{ warned: Warned[]; fault: string | null }> => {
      setLooking(true);
      try {
        const Query = { State: "Failed", Latest: true, Limit: 1000 } as const;
        const { data } = await askApi("listClearinghouseDeliveries", { Query });
        return { warned: warnedOf(claims, data.Items, zoned), fault: null };
      } catch (error) {
        return { warned: [], fault: wordsFor(error) };
      } finally {
        setLooking(false);
      }
    },
    [zoned],
  );

  /** `done` keeps those that are marked, so that a second try takes only the others. */
  const mark = useCallback(
    async (all: readonly Claim[], done: Set<number>): Promise<string | null> => {
      const claims = all.filter(({ ClaimNum }) => !done.has(ClaimNum));
      let isNextToPrint = false;
      const send = async (some: readonly Claim[]) => {
        const ClaimNums = some.map(({ ClaimNum }) => ClaimNum);
        const { saved, answers } = await saveAsking((Answers) =>
          save({ Body: { ClaimNums, ...(Object.keys(Answers).length > 0 && { Answers }) } }),
        );
        if (saved.ok) {
          isNextToPrint ||= (answers as Record<string, string>).next_insurance_claims === "Print";
          for (const ClaimNum of ClaimNums) done.add(ClaimNum);
          onPrinted(ClaimNums);
        }
        return saved;
      };
      const faultOf = (error: unknown) => (isCancelled(error) ? notYet : wordsFor(error));
      const left: Left[] = [];
      const first = await send(claims);
      if (!first.ok) {
        const isForAll = claims.length === 1 || isInDoubt(first.error) || isCancelled(first.error);
        // One that can't be marked stands in the way of no other.
        for (const claim of claims) {
          const saved = isForAll ? first : await send([claim]);
          if (!saved.ok) left.push({ claim, fault: faultOf(saved.error) });
        }
      }
      void reread();
      const count = claims.length - left.length;
      const next = isNextToPrint ? " The claims of the next insurance wait here to be printed." : "";
      if (count > 0) tell({ kind: "done", text: `${countText(count)} marked as sent.${next}` });
      return left.length > 0 ? notMarked(left) : null;
    },
    [save, saveAsking, onPrinted, reread, tell],
  );

  const show = useCallback(
    (claims: readonly Claim[], { note, why, isPreview }: { note?: string; why?: string; isPreview?: boolean } = {}) => {
      const ClaimNums = claims.map(({ ClaimNum }) => ClaimNum);
      const isOne = claims.length === 1;
      const done = new Set<number>();
      void open(
        <AskedPaper
          paper={{ Claims: ClaimNums }}
          title={isOne ? "Claim" : countText(claims.length)}
          log={ClaimNums.map((ClaimNum) => ({ Kind: isPreview ? "Claim" : "MultipleClaims", ClaimNum }))}
          note={note}
          {...(why && { print: { why } })}
          {...(isPreview && {
            onPrint: () => {
              for (const ClaimNum of ClaimNums) // Each press of Print is an act of its own.
                void logForm(
                  { Path: { ClaimNum }, Body: { Kind: "PrintedFromPreview" } },
                  { act: crypto.randomUUID() },
                );
            },
          })}
          question={
            isOne ? "Did the claim print? Then it counts as sent." : "Did every claim print? Then they count as sent."
          }
          yes="Yes, mark as sent"
          onYes={() => mark(claims, done)}
        />,
        { name: `claims on paper ${ClaimNums.join(" ")}`, comesBack: true, keepsPage: true },
      );
    },
    [open, mark, logForm],
  );

  const print = useCallback(
    async ({ claims, stopped, isAll }: Chosen) => {
      setWrong(
        stopped.length > 0
          ? `Not printed, because nobody knows yet whether it went already: ${stopped.map(claimName).join("; ")}.`
          : null,
      );
      if (claims.length === 0) return;
      const question = {
        title: `Print ${countText(claims.length)}?`,
        text: "No claims were selected. These are all claims here that go on paper.",
        yes: "Print",
      };
      if (isAll && !(await ask(question))) return;
      // One that a colleague has printed meanwhile is not printed again.
      const now = await reread();
      const wanted = new Set(claims.map(({ ClaimNum }) => ClaimNum));
      const waiting = now?.filter((one) => wanted.has(one.ClaimNum) && !isOpen(one)) ?? claims;
      if (waiting.length === 0) return tell({ kind: "info", text: "These claims no longer wait to be sent." });
      const found = await warned(waiting);
      if (found.warned.length > 0 || found.fault) {
        const isSure = await ask({
          title: "Print them anyway?",
          text: found.fault ? (
            `It could not be checked whether the payer already has these claims: ${found.fault}`
          ) : (
            <>
              <p>The payer may already have these claims. On paper they could reach the payer twice.</p>
              <ul className={styles.lines}>
                {found.warned.map(({ ClaimNum, text }) => (
                  <li key={ClaimNum}>
                    {`${waiting.flatMap((one) => (one.ClaimNum === ClaimNum ? claimName(one) : []))[0]}: ${text}`}
                  </li>
                ))}
              </ul>
              <p>Ask the payer first. No prints nothing now and takes these claims out of the selection.</p>
            </>
          ),
          yes: "Print anyway",
          no: "No",
          isCareful: true,
        });
        if (!isSure) return onPrinted(found.warned.map(({ ClaimNum }) => ClaimNum));
      }
      const some = waiting.slice(0, mostClaims);
      const note = `The first ${mostClaims} of ${waiting.length}. The others wait here, and can be printed next.`;
      show(some, some.length < waiting.length ? { note } : {});
    },
    [ask, onPrinted, reread, setWrong, show, tell, warned],
  );

  const preview = useCallback(
    async (claim: Claim) => {
      const why = "Nobody knows yet whether this claim went already. That has to be settled first.";
      if (isOpen(claim)) return show([claim], { why, isPreview: true });
      const found = await warned([claim]);
      const note = found.warned[0]?.text ?? found.fault;
      show([claim], { isPreview: true, ...(note && { note }) });
    },
    [show, warned],
  );
  return { isLooking, print, preview };
}
