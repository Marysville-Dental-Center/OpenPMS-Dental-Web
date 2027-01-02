// SPDX-License-Identifier: AGPL-3.0-or-later
// The steps of one ERA: matching its claims, entering what was paid on each, and the payment of all.

import { useRef, useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { Inside } from "../../../app/Inside";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { hasFeature } from "../../../app/picking/server";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useAsk } from "../../../ui/Dialog";
import { toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import styles from "../Billing.module.css";
import type { Words } from "../lists";
import { useGo, wordsFor } from "../parts";
import { AskedBefore } from "./AskedBefore";
import {
  type Already,
  alreadyOf,
  alreadyText,
  enteredFromThis,
  hasUnattached,
  isReceivedOtherwise,
  notSplitHere,
} from "./already";
import { sumOf } from "./amounts";
import { takesSame } from "./before";
import { ChooseClaim } from "./ChooseClaim";
import { EnterPayment, type Given } from "./EnterPayment";
import { EraClaimDetails } from "./EraClaimDetails";
import * as rules from "./era";
import { leftLines, postedText } from "./list";

const mostLines = 5;
/** So many claims are read at most: mostly the first has something that is on no payment yet. */
const mostRead = 20;
/** Whether a new insurance payment would have nothing on it. Null where that isn't known. */
export async function isAllOnPayments(
  claims: readonly rules.EraClaim[],
  missing: ReturnType<typeof useRights>["missing"],
): Promise<boolean | null> {
  const nums = new Set(
    claims.flatMap(({ Claim, MatchKind }) => (Claim && MatchKind !== "Detached" ? [Claim.ClaimNum] : [])),
  );
  if (nums.size === 0) return false;
  if (nums.size > mostRead || missing("ClaimView").needs) return null;
  for (const ClaimNum of nums) {
    const answer = await askApi("getClaimEdit", { Path: { ClaimNum } }).catch(() => null);
    const rows = answer?.data.ClaimProcs;
    if (!rows) return null;
    if (hasUnattached(rows)) return false;
  }
  return true;
}

const paidBefore: ReadonlySet<string> = new Set([enteredFromThis, "era_same_payment_other_era", "era_supplemental"]);

function Details({ claim }: { claim: rules.EraClaim }) {
  const { close } = useSidePanel();
  return (
    <Panel title={`EOB of ${rules.nameText(claim.Patient)}`} about={rules.datesText(claim)} isWide onClose={close}>
      <EraClaimDetails claim={claim} />
    </Panel>
  );
}

export function useEraSteps({
  EtransNum,
  TransactionSet,
  words,
  reread,
  onDeleted,
}: {
  EtransNum: number;
  TransactionSet: string | undefined;
  words: Words;
  /** The ERA as it is now; with `FindFor` the claims that were detached are looked for again. */
  reread: (FindFor?: readonly number[]) => Promise<rules.Era | undefined>;
  onDeleted: () => void;
}) {
  const { open } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const go = useGo();
  const { missing } = useRights();
  const saveAsking = useSaveAsking();
  const attachOne = useSave("attachEraClaim").save;
  const detachOne = useSave("detachEraClaim").save;
  const preview = useSave("previewEraClaim").save;
  const autoProcess = useSave("autoProcessEra").save;
  const finalize = useSave("finalizeEraPayment").save;
  const deleteNow = useSave("deleteEra").save;
  const [busy, setBusy] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const isRunning = useRef(false);
  const server = useRef<Parameters<typeof hasFeature>[0]>([]);
  server.current = useApi("getCapabilities", {}).data?.data.Parts ?? [];

  /** One step at a time. What goes wrong is said, and the ERA is read again. */
  const run = async (name: string, work: () => Promise<void>) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setBusy(name);
    setWrong(null);
    try {
      await work();
    } catch (error) {
      if (!isCancelled(error)) setWrong(wordsFor(error));
      await reread();
    } finally {
      isRunning.current = false;
      setBusy(null);
    }
  };
  const Path = { EtransNum };

  const attach = async (claims: readonly rules.EraClaim[], claim: rules.EraClaim, num: number, isPicked: boolean) => {
    const calls = rules.attachesOf(claims, claim, num, isPicked);
    for (const Body of calls) {
      const saved = await attachOne({ Path, Body });
      if (!saved.ok) throw saved.error;
    }
    return calls.length > 0;
  };

  const showDetails = (claim: rules.EraClaim) => void open(<Details claim={claim} />);

  /** Read anew, as somebody may have typed it a minute ago. Who may not look at claims has the sum that the ERA came with. */
  const rowsNow = async (ClaimNum: number) =>
    missing("ClaimView").needs ? null : ((await askApi("getClaimEdit", { Path: { ClaimNum } })).data.ClaimProcs ?? []);
  const before = (claim: rules.EraClaim, rows: Awaited<ReturnType<typeof rowsNow>>): Already | null => {
    if (claim.IsPreauth || claim.IsReversal) return null;
    if (rows) return alreadyOf(rows);
    return claim.Sums ? { all: toCents(claim.Sums.InsPayAmt), typed: null } : null;
  };

  /** The rows that the API proposes, after what it asks, beside the page. */
  const enter = async (era: rules.Era, claim: rules.EraClaim, ClaimNum: number) => {
    if (missing("InsPayCreate").needs) return showDetails(claim);
    const { ClpSegmentIndex } = claim;
    // For the whole payment as it is when it begins.
    const mayBeSame = hasFeature(server.current, "/etranss", "TypedPayments");
    const claims = era.Message?.Claims ?? [];
    const says = sumOf(rules.togetherWith(claims, claim), "Paid");
    let already: Already | null = null;
    let isOfThis = false;
    /** Why no procedure goes on a claim of its own, by these rows. Without them by what the ERA came with. */
    const whyNoSplit = (rows: Awaited<ReturnType<typeof rowsNow>>) => {
      const hasOfThis = isOfThis || claim.IsEntered || rules.isPartEntered(claim);
      const isReceived = rows
        ? isReceivedOtherwise(rows, hasOfThis)
        : !!claim.PaymentBefore?.PaidWithoutEra || (!hasOfThis && !!claim.Sums?.InsPayAmt);
      return isReceived ? notSplitHere : null;
    };
    let rowsThen: Awaited<ReturnType<typeof rowsNow>> = null;
    const reading = rowsNow(ClaimNum)
      .catch(() => null)
      .then((rows) => {
        rowsThen = rows;
        already = before(claim, rows);
      });
    const { saved, answers } = await saveAsking<"previewEraClaim", string>(
      async (Answers) => {
        // Who has said Yes to that question is asked others after it: what stands there is this ERA's all the same.
        isOfThis = enteredFromThis in Answers;
        const answered = await preview({
          Path,
          Body: {
            ...takesSame(mayBeSame),
            ClpSegmentIndex,
            ClaimNum,
            ...(Object.keys(Answers).length > 0 && { Answers }),
          },
        });
        await reading;
        return answered;
      },
      // Each of its questions is whether the money is on the claim already.
      (question) => {
        if (question.payment) return <AskedBefore question={question} />;
        const { code } = question;
        return paidBefore.has(code) ? alreadyText(already, says, says, isOfThis || code === enteredFromThis) : null;
      },
    );
    if (!saved.ok) throw saved.error;
    const after = nextOf(claims, ClpSegmentIndex);
    await open(
      <EnterPayment
        EtransNum={EtransNum}
        claim={claim}
        claims={claims}
        ClaimNum={ClaimNum}
        preview={saved.data}
        already={already}
        given={answers as Given}
        mayBeSame={mayBeSame}
        noSplit={whyNoSplit(rowsThen)}
        whyNoSplitNow={async () => whyNoSplit(await rowsNow(ClaimNum))}
        words={words}
        next={after && rules.nameText(after.Patient)}
        onSplit={() => void reread()}
        onSaved={() => void follow(ClpSegmentIndex)}
      />,
    );
  };

  /** Only one whose match is known goes on by itself; the others want a person first. */
  const nextOf = (claims: readonly rules.EraClaim[], after: number) => {
    const open = claims.filter((claim) => claim.ClpSegmentIndex === after || rules.enteredOf(claim) === "no");
    return rules.nextToEnter(open, after);
  };

  /** After one is saved the next claim follows. */
  const follow = async (after: number) => {
    const era = await reread();
    const next = era && nextOf(era.Message?.Claims ?? [], after);
    if (next) await take(next, era);
  };

  const take = (claim: rules.EraClaim, era: rules.Era) =>
    run("claim", async () => {
      const claims = era.Message?.Claims ?? [];
      const opening = rules.openingOf(claim);
      const num = claim.Claim?.ClaimNum;
      if (opening === "pick" || num === undefined) {
        const onChosen = (ClaimNum: number) => void match(claim, ClaimNum, claims);
        await open(
          <ChooseClaim EtransNum={EtransNum} TransactionSet={TransactionSet} claim={claim} onChosen={onChosen} />,
        );
        return;
      }
      if (claim.DoNamesDiffer) tell({ kind: "warning", text: rules.namesDiffer });
      const isNew = await attach(claims, claim, num, false);
      const now = isNew ? ((await reread()) ?? era) : era;
      if (opening === "payment") await enter(now, sameIn(now, claim), num);
      else if (missing("ClaimView").needs) showDetails(claim);
      else go(`/claims/${num}`);
    });

  /** A claim was picked by hand: it is stored at once, and its payment comes next. */
  const match = (claim: rules.EraClaim, ClaimNum: number, claims: readonly rules.EraClaim[]) =>
    run("claim", async () => {
      await attach(claims, claim, ClaimNum, true);
      const now = await reread();
      if (!now) return;
      const matched = sameIn(now, claim);
      if (matched.DoNamesDiffer) tell({ kind: "warning", text: rules.namesDiffer });
      if (rules.openingOf(matched) === "payment") await enter(now, matched, ClaimNum);
    });

  /** A line in the history of the claim, with what the payer remarks. One that isn't matched is picked first (FormEtrans835Edit:469). */
  const track = (claim: rules.EraClaim, claims: readonly rules.EraClaim[]) =>
    run("track", async () => {
      const num = claim.Claim?.ClaimNum;
      const note = async (ClaimNum: number, isPicked: boolean) => {
        if (await attach(claims, claim, ClaimNum, isPicked)) await reread();
        const onSaved = (error: number) => void (error !== 0 && withError(claim));
        await open(
          (close) => (
            <Inside id="claim-status" {...{ ClaimNum, onSaved }} note={rules.remarksOf(claim)} onClose={close} />
          ),
          { name: `claim status ${ClaimNum}` },
        );
      };
      if (num !== undefined) return note(num, false);
      const onChosen = (ClaimNum: number) => void run("track", () => note(ClaimNum, true));
      await open(
        <ChooseClaim EtransNum={EtransNum} TransactionSet={TransactionSet} claim={claim} onChosen={onChosen} />,
      );
    });
  /** With an error code there is nothing to post from this ERA. */
  const withError = ({ ClpSegmentIndex }: rules.EraClaim) =>
    run("detach", async () => {
      const saved = await detachOne({ Path, Body: { ClpSegmentIndex } });
      if (!saved.ok) throw saved.error;
      await reread();
      tell({ kind: "done", text: "The status is saved, and the claim is detached, as it has an error code." });
    });

  const detach = (marked: readonly rules.EraClaim[]) =>
    run("detach", async () => {
      const asked = rules.detachOf(marked);
      if ("refused" in asked) return setWrong(asked.refused);
      const isSure =
        !asked.question ||
        (await ask({ title: "Detach?", text: <p className={styles.words}>{asked.question}</p>, yes: "Detach" }));
      if (!isSure) return;
      for (const { ClpSegmentIndex } of asked.chosen) {
        const saved = await detachOne({ Path, Body: { ClpSegmentIndex } });
        if (!saved.ok) throw saved.error;
      }
      await reread();
      tell({ kind: "done", text: asked.chosen.length === 1 ? "The claim is detached." : "The claims are detached." });
    });

  const findAgain = (marked: readonly rules.EraClaim[]) =>
    run("find", async () => {
      const asked = rules.findAgainOf(marked);
      if ("refused" in asked) return setWrong(asked.refused);
      const now = await reread(asked.chosen);
      const claims = now?.Message?.Claims ?? [];
      const found = rules.foundAgain(
        claims,
        marked.map(({ ClpSegmentIndex }) => ClpSegmentIndex),
      );
      for (const { claim, num } of found) {
        const saved = await attachOne({ Path, Body: { ClpSegmentIndex: claim.ClpSegmentIndex, ClaimNum: num } });
        if (!saved.ok) throw saved.error;
      }
      await reread();
      tell({ kind: found.length > 0 ? "done" : "info", text: `${found.length} of ${marked.length} found.` });
    });

  const post = () =>
    run("auto", async () => {
      const saved = await autoProcess({ Path });
      if (!saved.ok) throw saved.error;
      const now = await reread();
      const { Left, PaymentFinalizationError } = saved.data;
      const lines = [postedText(saved.data), ...leftLines(Left, now?.Message?.Claims ?? [])];
      if (Left.length > 0 || PaymentFinalizationError) setWrong(lines.join("\n"));
      else tell({ kind: "done", text: lines.join(" ") });
    });

  const finish = (era: rules.Era) =>
    run("finalize", async () => {
      const claims = era.Message?.Claims ?? [];
      const isAll = rules.saysAllOnPayments(era) ? false : await isAllOnPayments(claims, missing);
      if (isAll) return setWrong(rules.nothingToFinalize);
      const left = rules.stillToEnter(claims);
      // What is on no payment yet may be another check's, typed since then.
      const isUnsure = rules.countsAsFinalized(era);
      if (left.length > 0 || isUnsure) {
        const more = left.length - mostLines;
        const lines = [
          ...(isUnsure ? [rules.mayBeFinalized] : []),
          ...left.slice(0, mostLines),
          ...(more > 0 ? [`And ${more} more.`] : []),
        ];
        const text = lines.map((line) => <p key={line}>{line}</p>);
        if (!(await ask({ title: "Finalize the payment anyway?", text, yes: "Yes", no: "No", isCareful: true })))
          return;
      }
      const { saved } = await saveAsking((Answers) =>
        finalize({ Path, Body: { Partial: true, ...(Object.keys(Answers).length > 0 && { Answers }) } }),
      );
      if (!saved.ok) throw saved.error;
      // Its data come first, then its claims. Until both are saved it can be taken away again.
      go(`/insurance/payments?payment=${saved.data.ClaimPaymentNum}&new=1`);
    });

  const remove = (era: rules.Era) =>
    run("delete", async () => {
      const isSure = await ask({
        title: "Delete this ERA?",
        text: "You are about to delete this ERA. It can't be undone.",
        yes: "Delete",
        isDanger: true,
      });
      if (!isSure) return;
      const saved = await deleteNow({ Path }, { etag: era.Etrans.ETag });
      if (!saved.ok) throw saved.error;
      onDeleted();
      tell({ kind: "done", text: "The ERA is deleted." });
      go("/insurance/eras");
    });

  return { busy, wrong, setWrong, take, track, showDetails, detach, findAgain, post, finish, remove };
}

const sameIn = (era: rules.Era, claim: rules.EraClaim): rules.EraClaim =>
  era.Message?.Claims.find(({ ClpSegmentIndex }) => ClpSegmentIndex === claim.ClpSegmentIndex) ?? claim;
