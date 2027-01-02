// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim: where it stands, what each procedure should bring, what insurance paid (docs/pages/claim.md). Enter Payment takes the place of
// the procedures, so nothing is hidden while one types.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask as askApi } from "../../../api/client";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useDocuments } from "../../../app/dictation/settings";
import { Inside } from "../../../app/Inside";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { changedText } from "../../../app/ownSave";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { useWhose } from "../../../app/whose";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import type { Key } from "../../../ui/grid/select";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries, SplitButton } from "../../../ui/Menu";
import { dollars } from "../../../ui/money";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import { NewAdjustment } from "../adjustment/Adjustment";
import { AddStatus, EditStatus } from "../claims/AddStatus";
import { AttachmentsPanel } from "../claims/AttachmentsPanel";
import styles from "../claims/Claim.module.css";
import { ClaimHead, MoreOfClaim, Payments, Procedures, StatusHistory } from "../claims/ClaimCards";
import { ClaimProcedure } from "../claims/ClaimProcedurePanel";
import { beginPayment, type Mode, type Payment, stillOpen } from "../claims/claim-payment";
import { type ClaimProc, claimRows, type Data } from "../claims/claim-rows";
import { resendChoices, saveBody, saveFault } from "../claims/claim-save";
import {
  claimBlocks,
  deleteQuestion,
  mainAction,
  splitProcedures,
  typeText,
  usualPayment,
} from "../claims/claim-state";
import { type About, EditClaim } from "../claims/EditClaim";
import { EnterPayment, modeNames } from "../claims/EnterPayment";
import { FinalizePayment, wordsOf } from "../claims/FinalizePayment";
import { HoldBar } from "../claims/HoldBar";
import { NarrativeBar } from "../claims/NarrativeBar";
import {
  lettersNotShown,
  noteRoom,
  openNarrative,
  toNote,
  type Waiting,
  waitsFor,
  whyNoFile,
} from "../claims/narrative";
import { useClaim } from "../claims/OfClaim";
import { Overpaid } from "../claims/OverpaidPanel";
import {
  bandingAddress,
  bandingRows,
  goToBanding,
  type Left,
  leftText,
  nextClaims,
  noBanding,
  notHere,
  paidOnBanding,
} from "../claims/ortho-banding";
import { SeatBar } from "../claims/SeatBar";
import { makingWith, useClaimSaves } from "../claims/saves";
import { TotalPayment } from "../claims/TotalPaymentPanel";
import { totalBlock, totalName, totalPayments } from "../claims/total";
import { Underpaid } from "../claims/Underpaid";
import { useCarrierLabel, useClaimPaper } from "../claims/useClaimPaper";
import { useFreshClaim } from "../claims/useFreshClaim";
import { useHold } from "../claims/useHold";
import type { Lists } from "../lists";
import { useTransferSaves } from "../transfer/saves";

export default function Claim({ number = 0 }: PageProps) {
  const { missing, isKnown } = useRights();
  const blocked = missing("ClaimView");
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const { data, lists, error, again } = useClaim(number, isKnown && !isBlocked);
  useWhose(data?.PatNum, "account");
  if (isBlocked)
    return (
      <Plain>
        <Locked {...blocked} />
      </Plain>
    );
  if (error instanceof ApiError && error.status === 404 && error.code !== "operation_not_allowed")
    return (
      <Plain>
        <Empty title="The claim has been deleted." />
      </Plain>
    );
  if (data && lists) return <Shown key={number} data={data} lists={lists} />;
  const trouble = error ? troubleOf(error) : null;
  return (
    <Plain>
      {trouble ? (
        <Failed title="The claim cannot be shown now." request={trouble.request} onRetry={again}>
          <p>{[trouble.title, trouble.text].filter(Boolean).join(". ")}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Plain>
  );
}

const Plain = ({ children }: { children: ReactNode }) => (
  <div className={styles.page}>
    <PageHead title="Claim" />
    {children}
  </div>
);

const modeOf = {
  ByTotal: "byTotal",
  ByProcedure: "byProcedure",
  Supplemental: "supplemental",
  InPlace: "correct",
} as const;
/** What went out to a payer. */
const sentKinds: ReadonlySet<string> = new Set([
  "Claim_CA",
  "ClaimCOB_CA",
  "Predeterm_CA",
  "ClaimReversal_CA",
  "ClaimSent",
  "Claim_Ramq",
  "ClaimPrinted",
]);
/** What is said when a payment could not be entered. */
const payFault = (error: unknown): string => {
  if (isInDoubt(error))
    return "No answer came, so the payment may be entered already. Press Save Payment again: it is entered only once. Or press Cancel and look at the procedures.";
  if (error instanceof ApiError && error.status === 412)
    return "This claim was changed meanwhile, perhaps by this payment itself. Press Cancel, look at the procedures, and enter the payment again if it isn't there.";
  return wordsOf(error);
};
const notSavedYet = "A payment is typed that is not saved yet. Save Payment first, or cancel it.";
const isOff = ({ needs, why }: Blocked) => Boolean(needs || why);
const isAttaching = (enter: string | undefined) => enter === "attachments" || enter === "image" || enter === "paste";

type Outcome = { ok: true } | { ok: false; error: unknown };

function Shown({ data, lists }: { data: Data; lists: Lists }) {
  const { Claim, ClaimNum, PatNum } = data;
  const today = useToday();
  const router = useRouter();
  const rights = useRights();
  const memory = useQueryClient();
  const tell = useTell();
  const ask = useAsk();
  const choose = useChoose();
  const { open, close } = useSidePanel();
  const isNewNow = makingWith(memory, ClaimNum) !== undefined;
  const mayChange = !isOff(claimBlocks(data, lists, rights, { today, isNew: isNewNow }).save);
  const reread = () => void memory.invalidateQueries({ queryKey: ["getClaimEdit"] });
  const { hold, take, release } = useHold(ClaimNum, { isWanted: mayChange, onTaken: reread });
  const heldBy =
    hold.is === "theirs" || hold.is === "free"
      ? `${hold.holder.UserName || "Somebody else"} has this claim open.`
      : hold.is === "lost"
        ? "This claim is no longer yours to change."
        : undefined;
  const saves = useClaimSaves({ ClaimNum, ETag: Claim.ETag });
  const rows = useMemo(() => claimRows(data, lists), [data, lists]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = rows.filter((row) => selected.has(row.key)).map(({ of }) => of);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    text: string;
    isDoubt: boolean;
    isDone?: boolean;
    waitsFor?: readonly Waiting[];
  } | null>(null);
  const blocks = claimBlocks(data, lists, rights, { today, isNew: isNewNow, heldBy });
  const isPreAuth = Claim.ClaimType === "PreAuth";
  const usual: Mode = usualPayment(blocks) === "byTotal" ? "ByTotal" : "ByProcedure";
  // From the account one comes here to enter a payment: then that is open already.
  const [{ enter }, setAddress] = useAddress();
  // With the claim as it was when one began: a payment is never entered on a claim that is another one by now, and the same payment sent
  // again after a lost answer is the same save, so that it is entered once.
  const isToEnter = enter === "payment" || enter === "banding";
  // To the claim with the banding one comes from another claim of the same treatment: for a further payment of its banding procedures.
  const comesFor: { mode: Mode; chosen: readonly ClaimProc[] } =
    enter === "banding" ? { mode: "Supplemental", chosen: bandingRows(data, lists) } : { mode: usual, chosen: [] };
  const [payment, setPayment] = useState<{ first: Payment; data: Data } | null>(() => {
    const { mode, chosen } = comesFor;
    if (!isToEnter || isOff(blocks[modeOf[mode]])) return null;
    const begun = beginPayment(mode, data, lists, { chosen });
    if (!("payment" in begun)) return null;
    const taken = begun.payment.lines.flatMap(({ of }) => of.ClaimProcNum ?? []);
    return paidOnBanding(mode, data, lists, taken) ? null : { first: begun.payment, data };
  });
  const paying = useClaimSaves({ ClaimNum, ETag: payment?.data.Claim.ETag ?? Claim.ETag });
  const endPayment = () => {
    setPayment(null);
    if (enter) setAddress({ enter: undefined }, { replace: true });
  };
  const account = `/patients/${PatNum}/account`;

  // ---- What one does --------------------------------------------------------------------------------------------------------------------

  const failed = (error: unknown) => {
    if (isCancelled(error)) return;
    const isChanged = error instanceof ApiError && error.status === 412;
    const text = isChanged
      ? changedText(
          error,
          "This claim",
          "Someone else changed this claim meanwhile. Nothing was saved; look at it and try again.",
        )
      : wordsOf(error);
    setMessage({ text, isDoubt: isInDoubt(error), waitsFor: waitsFor(error, ClaimNum) });
  };
  /** One after the other: the second would go with the version before the first. */
  const run = async (name: string, save: () => Promise<Outcome>, done: string) => {
    if (busy) return false;
    setMessage(null);
    setBusy(name);
    const saved = await save();
    setBusy(null);
    if (!saved.ok) {
      failed(saved.error);
      return false;
    }
    tell({ kind: "done", text: done });
    return true;
  };

  const transfers = useTransferSaves();
  /** What the patient paid too much on a received claim goes to what is still owed on it, where the practice wants that. Who may not hears nothing. */
  const moveRest = async (done = "The payment is saved.") => {
    const moved = await transfers.afterClaim(PatNum, ClaimNum);
    if (moved.ok || (moved.error instanceof ApiError && moved.error.status === 403)) return;
    const text = isInDoubt(moved.error)
      ? `${done} It isn't known whether the money that it left over was moved. Look at the account in a minute.`
      : `${done} The money that it left over was not moved: ${wordsOf(moved.error)}`;
    tell({ kind: "warning", text });
  };
  /** By Procedure can leave rows open on a claim that counts as received by then. */
  const receiveRest = async (open: readonly ClaimProc[]) => {
    const title = "Mark all as received?";
    const text =
      "Not all claim procedures on the claim are marked received. Would you like to mark them all as received?";
    if (open.length === 0 || !(await ask({ title, text, yes: "Mark all", no: "No" }))) return;
    const failed = await paying.receiveRest(open.flatMap(({ ClaimProcNum }) => ClaimProcNum ?? []));
    if (!failed) return;
    const said = isInDoubt(failed.error) ? "No answer came." : wordsOf(failed.error);
    tell({ kind: "warning", text: `The payment is saved. Not all procedures were marked received: ${said}` });
  };
  /** As after a payment: once no row is open the claim is received, and what the patient paid too much on it is moved. `open`: why it isn't. `hasNext`: a claim of the next insurance waits for it. */
  const receiveClaim = async (): Promise<{ open?: string | undefined; hasNext?: boolean }> => {
    const { data: fresh } = await askApi("getClaimEdit", { Path: { ClaimNum } });
    const isOpen = fresh.ClaimProcs.some((one) => one.Status === "NotReceived" && !one.IsOverpay);
    if (isOpen || fresh.Claim.ClaimStatus === "R") return {};
    const received = { ClaimStatus: "R" };
    const fault = saveFault(fresh, received, lists);
    const body = saveBody(fresh, received, { today });
    if (fault || !body) return { open: fault };
    const saved = await saves.save(body, fresh.Claim.ETag);
    if (!saved.ok)
      return { open: isInDoubt(saved.error) ? "No answer came, so look at its status." : wordsOf(saved.error) };
    await moveRest("The claim is received.");
    const isToCount = lists.isOn("ClaimPrimaryReceivedRecalcSecondary");
    const isAsked = lists.isOn("PromptForSecondaryClaim") && rights.may("ClaimSend");
    let hasNext = false;
    if (!isToCount && !isAsked) return {};
    for (const next of nextClaims(fresh)) {
      const again = await saves.recalculateNext(next, isToCount);
      if (again.ok) hasNext ||= again.isHeld && isAsked;
      else
        tell({
          kind: "warning",
          text: `The claim is received. The estimates of the next insurance's claim were not worked out anew: ${wordsOf(again.error)}`,
        });
    }
    return { hasNext };
  };
  /** The payment of an ortho treatment goes to the claim with its banding, where the practice or the carrier wants them together. */
  const payOnBanding = async (rows: readonly ClaimProc[]) => {
    if (busy || !(await ask(goToBanding(rows.length === 0)))) return;
    setMessage(null);
    setBusy("banding");
    try {
      const Query = { Parts: ["OrthoBanding" as const] };
      const { data: found } = await askApi("getClaimEdit", { Path: { ClaimNum }, Query });
      const banding = found.OrthoBanding?.ClaimNum ?? null;
      // One that is refused doesn't hold up the others.
      const left: Left[] = [];
      for (const { ClaimProcNum = 0 } of rows) {
        const saved = await saves.receiveWithNothing(ClaimProcNum);
        if (!saved.ok) left.push({ ClaimProcNum, why: wordsOf(saved.error), isDoubt: isInDoubt(saved.error) });
      }
      const nameOf = (number: number) =>
        data.ClaimProcs.find((one) => one.ClaimProcNum === number)?.CodeSent || "A procedure";
      const { open, hasNext = false } =
        left.length === 0
          ? await receiveClaim().catch((error: unknown) => ({ open: wordsOf(error), hasNext: false }))
          : { open: undefined };
      const wrong = [
        left.length > 0 && leftText(rows.length, left, nameOf),
        open && `The procedures are received with 0.00, but the claim is not marked as received: ${open}`,
        !banding && noBanding,
      ].filter(Boolean);
      if (wrong.length > 0) {
        const there = banding ? [{ text: "Go to the claim with the banding", address: bandingAddress(banding) }] : [];
        setMessage({ text: wrong.join(" "), isDoubt: left.some((one) => one.isDoubt), waitsFor: there });
      } else if (banding) {
        const next = hasNext ? " There is a claim of the next insurance for it: look at it in the account." : "";
        if (rows.length > 0)
          tell({ kind: next ? "warning" : "done", text: `Received there with 0.00. Enter the payment here.${next}` });
        router.history.push(bandingAddress(banding));
      }
    } catch (error) {
      failed(error);
    } finally {
      setBusy(null);
    }
  };
  const elsewhereFor = (mode: Mode, begun: ReturnType<typeof beginPayment>) =>
    paidOnBanding(
      mode,
      data,
      lists,
      "payment" in begun ? begun.payment.lines.flatMap(({ of }) => of.ClaimProcNum ?? []) : [],
    );
  const pay = (mode: Mode, rows = chosen) => {
    const begun = beginPayment(mode, data, lists, { chosen: rows });
    const elsewhere = elsewhereFor(mode, begun);
    if (elsewhere && "rows" in elsewhere) return void payOnBanding(elsewhere.rows);
    if (elsewhere) return tell({ kind: "info", text: elsewhere.refusal });
    if ("refusal" in begun) return tell({ kind: "info", text: begun.refusal });
    setMessage(null);
    setPayment({ first: begun.payment, data });
  };
  // One came here to enter a payment, and none is open: it is said why, or asked where it goes.
  const entering = useRef(() => {});
  entering.current = () => {
    if (payment || !isToEnter) return;
    const why = blockedText(blocks[modeOf[comesFor.mode]]);
    if (why) tell({ kind: "info", text: why });
    else pay(comesFor.mode, [...comesFor.chosen]);
  };
  useEffect(() => entering.current(), []);
  const finalize = (isAfterEntry: boolean) =>
    void open(<FinalizePayment ClaimNum={ClaimNum} isAfterEntry={isAfterEntry} onClose={close} />, {
      name: `finalize ${ClaimNum}`,
    });
  // Only when the form of the payment is gone: as long as it is there, it has something that isn't saved.
  const [wantsCheck, setWantsCheck] = useState(false);
  const askForCheck = useRef(finalize);
  askForCheck.current = finalize;
  const isCheckDue = wantsCheck && payment === null;
  useEffect(() => {
    if (!isCheckDue) return;
    setWantsCheck(false);
    askForCheck.current(true);
  }, [isCheckDue]);

  // A claim that New Claim made just now: it is kept with Save, or taken back. Then come the claims of the other plans.
  const fresh = useFreshClaim(data, lists);
  const paper = useClaimPaper(data, saves);
  const label = useCarrierLabel(data.InsPlans.find((one) => one.PlanNum === Claim.PlanNum)?.CarrierNum);
  const paperOff = fresh.isNew
    ? { why: "Save the new claim first." }
    : heldBy
      ? { why: heldBy }
      : rights.missing("ClaimSend");
  /** What was sent last, and the payer's answer to it. */
  const history = async () => {
    try {
      const { data: found } = await askApi("listEtrans", { Query: { ClaimNum, Limit: 1000 } });
      const last = found.Items.filter(({ Etype }) => sentKinds.has(Etype ?? ""))
        .toSorted((one, other) => (one.DateTimeTrans ?? "").localeCompare(other.DateTimeTrans ?? ""))
        .at(-1);
      if (last?.EtransNum) router.history.push(`/insurance/messages/${last.EtransNum}`);
      else tell({ kind: "info", text: "No history found of sent e-claim." });
    } catch (error) {
      failed(error);
    }
  };
  /** One of several, as the day and the amount tell them apart. */
  const viewOne = async (
    title: string,
    all: readonly { value: string; label: string }[],
    go: (value: string) => void,
  ) => {
    const [only, ...others] = all;
    if (!only) return;
    const value = others.length === 0 ? only.value : await choose({ title, text: "Which one?", choices: [...all] });
    if (value !== null) go(value);
  };
  const eobs = data.Payments.filter(({ HasEob }) => HasEob).map(({ ClaimPaymentNum, CheckDate, InsPayAmt }) => ({
    value: String(ClaimPaymentNum),
    label: [shortDate(CheckDate), dollars(InsPayAmt)].filter(Boolean).join(", "),
  }));
  const preAuthEobs = () =>
    void open(<Inside id="preauth-eobs" ClaimNumPreAuth={ClaimNum} onChanged={reread} />, {
      name: `EOB of claim ${ClaimNum}`,
    });
  const openPaid = (ClaimPaymentNum: number | string, more = "") =>
    router.history.push(`/insurance/payments?payment=${ClaimPaymentNum}${more}`);
  const eras = data.EraEtransNums.map((num, at) => ({ value: String(num), label: `ERA ${at + 1}` }));
  const untold = fresh.isNew ? undefined : openNarrative(data);
  const attach = async (narrative?: string, start?: "image" | "paste") => {
    // Whichever way it comes: the payer reads the file, so nobody attaches one with question marks unasked.
    const missing = narrative === undefined ? [] : lettersNotShown(narrative);
    const text = `The file can't show these letters: ${missing.join(" ")}. A question mark stands in their place.`;
    if (missing.length > 0 && !(await ask({ title: "Attach the narrative?", text, yes: "Attach" }))) return;
    void open(
      <AttachmentsPanel
        ClaimNum={ClaimNum}
        {...(narrative !== undefined && { narrative })}
        {...(start && { start })}
        onClose={close}
      />,
      // The panel in which it was written stays below until the claim has it.
      { name: `claim attachments ${ClaimNum}`, comesBack: narrative !== undefined },
    );
  };
  // From the account one comes here for its attachments and its form as well. They open once, and not again when the page is loaded anew.
  const isBegun = useRef(false);
  useEffect(() => {
    if (isBegun.current || (enter !== "paper" && !isAttaching(enter))) return;
    isBegun.current = true;
    setAddress({ enter: undefined }, { replace: true });
    const off = enter === "paper" ? paperOff : fresh.isNew ? { why: "Save the new claim first." } : blocks.save;
    if (isOff(off)) tell({ kind: "info", text: blockedText(off) ?? "" });
    else if (enter === "paper") paper();
    else void attach(undefined, enter === "attachments" ? undefined : enter);
  });
  const edit = (about: About = "Claim", note?: string) =>
    void open(
      <EditClaim
        ClaimNum={ClaimNum}
        about={about}
        {...(note !== undefined && { note })}
        isNew={fresh.isNew}
        onSaved={fresh.onSaved}
        onClose={close}
      />,
      { name: `edit claim ${ClaimNum} ${about}`, comesBack: note !== undefined },
    );
  const openPanel = useOpenPanel();
  const documents = useDocuments();
  const writeNarrative = documents && (
    <Button
      {...blocks.save}
      {...documents}
      {...(fresh.isNew && { why: "Save the new claim first." })}
      onPress={() =>
        void openPanel("claim-narrative", {
          ...{ PatNum, ClaimNum },
          carrier: lists.carrier(data.InsPlans.find((one) => one.PlanNum === Claim.PlanNum)?.CarrierNum),
          note: { plain: toNote, most: noteRoom(data) },
          onNote: (note) => edit("General", note),
          onFile: (narrative) => void attach(narrative),
          whyNoFile: whyNoFile(data),
        })
      }
    >
      Write Narrative
    </Button>
  );
  const resend = async () => {
    const answer = await choose({
      title: "Resend Claim",
      text: "Which one is it?",
      choices: resendChoices.map((one) => ({ value: String(one.AsReplacement), label: one.text })),
    });
    if (answer !== null) await run("resend", () => saves.resend(answer === "true"), "The claim was sent again.");
  };
  const split = async () => {
    const which = splitProcedures(data, chosen);
    if ("refusal" in which) return tell({ kind: "info", text: which.refusal });
    const count = which.ProcNums.length;
    const text = `${count === 1 ? "The selected procedure goes" : `The ${count} selected procedures go`} to a new claim of the same kind.`;
    if (!(await ask({ title: "Split Claim", text, yes: "Split Claim" }))) return;
    await run("split", () => saves.split(which.ProcNums), "The claim was split.");
  };
  const remove = async () => {
    const lines = deleteQuestion(data, lists).split("\n");
    const title = lines.pop() ?? "Delete Claim?";
    if (!(await ask({ title, text: lines.join(" "), yes: "Delete", isDanger: true }))) return;
    if (await run("delete", saves.remove, "The claim was deleted.")) router.history.push(account);
  };

  // ---- Buttons --------------------------------------------------------------------------------------------------------------------------

  const openTotal = (of: ClaimProc) => {
    const ClaimProcNum = of.ClaimProcNum ?? 0;
    void open(<TotalPayment ClaimNum={ClaimNum} ClaimProcNum={ClaimProcNum} onClose={close} />, {
      name: `total payment ${ClaimProcNum}`,
    });
  };
  const totals = totalPayments(data).map((of) => ({
    of,
    text: ["Total Payment", totalName(of)].join(" of "),
    off: fresh.isNew ? { why: "Save the new claim first." } : totalBlock(of, rights, blocks.save),
  }));
  const openOver = () =>
    void open(<Overpaid ClaimNum={ClaimNum} onClose={close} />, { name: `claim overpaid ${ClaimNum}` });
  /** With a double click: the total payment, the pending over- or underpayment, or Edit Claim Procedure. */
  const openRow = ({ of }: { of: ClaimProc }) => {
    const total = totals.find((one) => one.of === of);
    if (!total) {
      if (of.IsOverpay) return openOver();
      const ClaimProcNum = of.ClaimProcNum ?? 0;
      if (fresh.isNew) return tell({ kind: "info", text: "Save the new claim first." });
      return void open(<ClaimProcedure ClaimProcNum={ClaimProcNum} from="claim" onClose={close} />, {
        name: `claim procedure ${ClaimProcNum}`,
      });
    }
    const why = blockedText(total.off);
    if (why) tell({ kind: "info", text: why });
    else openTotal(of);
  };
  const openStatus = ({ key, at }: { key: number; at: string }) => {
    const why = blockedText(rights.missing("ClaimHistoryEdit", at ? { day: at.slice(0, 10) } : {}));
    if (why) return tell({ kind: "info", text: why });
    void open(<EditStatus ClaimNum={ClaimNum} ClaimTrackingNum={key} onClose={close} />, { name: `status ${key}` });
  };
  /** For the one marked procedure, once it is completed. */
  const [only] = chosen;
  const marked = chosen.length === 1 && only?.ProcNum ? only.ProcNum : undefined;
  const isCompleted = data.Procedures.some((one) => one.ProcNum === marked && one.ProcStatus === "C");
  const addAdjustment = () =>
    marked && void open(<NewAdjustment given={{ PatNum, ProcNum: marked, asksSource: true }} onClose={close} />);
  const main = mainAction(data);
  const payModes = (isPreAuth ? ["ByProcedure"] : ["ByTotal", "ByProcedure", "Supplemental"]) as readonly Mode[];
  const payEntries = payModes.map((mode) => ({
    text: modeNames[mode],
    onSelect: () => pay(mode),
    ...blocks[modeOf[mode]],
  }));
  const send = () => void run("send", saves.send, "The claim was sent.");
  const more: MenuEntries = [
    ...(main === "pay" ? [] : payEntries.map((one) => ({ ...one, text: `Enter Payment: ${one.text}` }))),
    ...(main === "pay" && Claim.ClaimStatus === "P" ? [{ text: "Send", onSelect: send, ...blocks.send }] : []),
    { text: modeNames.InPlace, onSelect: () => pay("InPlace"), ...blocks.correct },
    ...totals.map(({ of, text, off }) => ({ text, onSelect: () => openTotal(of), ...off })),
    {
      text: "Split Claim",
      onSelect: () => void split(),
      ...blocks.split,
      // What is typed would be gone with the row, without a word.
      ...(payment && { why: notSavedYet }),
    },
    {
      text: "Ins Overpaid or Underpaid",
      onSelect: () => openOver(),
      ...(blocks.save.why && { why: blocks.save.why }),
      ...(fresh.isNew && { why: "Save the new claim first." }),
    },
    { text: "Finalize Payment", onSelect: () => finalize(false), ...blocks.finalize },
    ...(lists.isOn("AllowProcAdjFromClaim")
      ? [
          {
            text: "Add Adjustment",
            onSelect: addAdjustment,
            ...rights.missingAny(["AdjustmentCreate", "AdjustmentEditZero"]),
            ...(!marked
              ? { why: "Select one procedure to add an adjustment." }
              : !isCompleted && { why: "Adjustments may only be added to completed procedures." }),
            ...(heldBy && { why: heldBy }),
          },
        ]
      : []),
    "line",
    {
      text: "View ERA",
      onSelect: () => void viewOne("View ERA", eras, (num) => router.history.push(`/insurance/eras?era=${num}`)),
      ...(eras.length === 0 && { why: "No ERA came for this claim." }),
    },
    "line",
    { text: "Label", onSelect: label.print, ...(label.why && { why: label.why }) },
    { text: "Preview", onSelect: paper, ...paperOff },
    { text: "History", onSelect: () => void history() },
    "line",
    { text: "Delete", onSelect: () => void remove(), isDanger: true, ...blocks.delete },
  ];
  const editButton = (about: About) => (
    <Button icon="edit" {...blocks.save} aria={{ "aria-label": `Edit ${about}` }} onPress={() => edit(about)}>
      Edit
    </Button>
  );

  return (
    <div className={styles.page}>
      <PageHead
        title="Claim"
        actions={
          fresh.isNew ? (
            <>
              <Button busy={fresh.busy === "cancel"} onPress={() => void fresh.cancel()}>
                Cancel
              </Button>
              <Button kind="primary" busy={fresh.busy === "save"} onPress={() => void fresh.save()}>
                Save
              </Button>
            </>
          ) : (
            <>
              <Button icon="print" onPress={paper} {...paperOff}>
                Print
              </Button>
              {main !== "send" && !payment && (
                <Button {...blocks.resend} busy={busy === "resend"} onPress={() => void resend()}>
                  Resend
                </Button>
              )}
              {main === "send" && (
                <Button kind="primary" {...blocks.send} busy={busy === "send"} onPress={send}>
                  Send
                </Button>
              )}
              {main === "pay" && !payment && (
                <SplitButton
                  kind="primary"
                  menuLabel="Other ways to enter the payment"
                  entries={payEntries}
                  {...blocks[modeOf[usual]]}
                  onPress={() => pay(usual)}
                >
                  Enter Payment
                </SplitButton>
              )}
              <MenuButton entries={more} icon="more" iconOnly>
                More actions
              </MenuButton>
            </>
          )
        }
      >
        <Link to={account} className={styles.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
        <div className={styles.marks}>
          <Mark kind="accent">{typeText(Claim.ClaimType)}</Mark>
          <Mark>{dollars(data.Totals.FeeBilled)}</Mark>
        </div>
      </PageHead>
      {fresh.isNew && (
        <Bar kind={fresh.message ? "danger" : "info"}>
          {fresh.message ?? "This claim was made just now. Save keeps it, and Cancel takes it back."}
        </Bar>
      )}
      {message && (
        <Bar kind={message.isDone ? "info" : message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
          {message.text}
          {message.waitsFor?.map(({ text, address }) => (
            <span key={address}>
              {" "}
              <Link to={address}>{text}</Link>
            </span>
          ))}
        </Bar>
      )}
      {(hold.is === "theirs" || hold.is === "free" || hold.is === "lost") && (
        <HoldBar hold={hold} onTake={take} onRelease={release} />
      )}
      <SeatBar
        data={data}
        lists={lists}
        blocked={
          fresh.isNew
            ? { why: "Save the new claim first." }
            : heldBy
              ? { why: heldBy }
              : payment
                ? { why: notSavedYet }
                : rights.missing("ClaimSend")
        }
        saves={saves}
        onSplit={(text, others) =>
          setMessage({
            text,
            isDoubt: false,
            isDone: true,
            waitsFor: others.map((number) => ({ text: "Open that claim", address: `/claims/${number}` })),
          })
        }
        onFailed={failed}
      />
      {untold && (
        <NarrativeBar
          open={untold}
          blocked={blocks.save}
          onNote={(note) => edit("General", note)}
          onFile={(narrative) => void attach(narrative)}
        />
      )}
      <ClaimHead data={data} lists={lists} edit={editButton("Claim")} />
      {payment ? (
        <EnterPayment
          data={payment.data}
          lists={lists}
          first={payment.first}
          blocks={{
            ByTotal: blocks.byTotal,
            ByProcedure: blocks.byProcedure,
            Supplemental: blocks.supplemental,
            InPlace: blocks.correct,
          }}
          chosen={chosen}
          notHere={(mode, begun) => {
            const found = elsewhereFor(mode, begun);
            return found ? notHere(found) : undefined;
          }}
          onClose={endPayment}
          onSave={async (body) => {
            const saved = await paying.receive(body);
            if (!saved.ok) return isCancelled(saved.error) ? { saved } : { saved, text: payFault(saved.error) };
            endPayment();
            tell({ kind: "done", text: isPreAuth ? "The estimates were saved." : "The payment was saved." });
            // A correction receives nothing, so neither a transfer nor a check follows.
            if (body.Mode === "InPlace") return { saved };
            await receiveRest(stillOpen(payment.data, body));
            // One after the other: each writes to the family's account.
            if (saved.data.ClaimStatus === "R") await moveRest();
            // Right after the amounts comes the check. Where the practice does that for all claims at once, it waits for Batch Insurance.
            const canFinalize = rights.may("InsPayCreate") && !lists.isOn("ClaimPaymentBatchOnly");
            if (!isPreAuth && canFinalize && body.Procedures?.some((one) => one.InsPayAmt)) setWantsCheck(true);
            return { saved };
          }}
        />
      ) : (
        <Procedures
          data={data}
          lists={lists}
          rows={rows}
          selected={selected}
          onSelect={setSelected}
          onOpen={openRow}
          actions={
            <Button
              {...blocks.recalculate}
              busy={busy === "recalculate"}
              onPress={() => void run("recalculate", saves.recalculate, "The estimates were calculated again.")}
            >
              Recalculate Estimates
            </Button>
          }
        />
      )}
      <div className={styles.two}>
        <StatusHistory
          data={data}
          lists={lists}
          onOpen={openStatus}
          actions={
            <Button
              icon="add"
              {...rights.missing("UpdateCustomTracking")}
              onPress={() =>
                void open(<AddStatus ClaimNum={ClaimNum} onClose={close} />, { name: `claim status ${ClaimNum}` })
              }
            >
              Add
            </Button>
          }
        />
        <Payments
          data={data}
          lists={lists}
          onOpen={openPaid}
          actions={
            isPreAuth ? (
              <Button onPress={preAuthEobs} {...(fresh.isNew && { why: "Save the new claim first." })}>
                {data.HasPreAuthEob ? "View EOB" : "Add EOB"}
              </Button>
            ) : (
              <Button
                onPress={() => void viewOne("View EOB", eobs, (num) => openPaid(num, "&eob=1"))}
                {...(eobs.length === 0 && { why: "There are no EOBs for this claim." })}
              >
                View EOB
              </Button>
            )
          }
        >
          <Underpaid
            text={Claim.ReasonUnderPaid ?? ""}
            etag={Claim.ETag}
            blocked={fresh.isNew ? { why: "Save the claim first." } : blocks.save}
            save={saves.save}
          />
        </Payments>
      </div>
      <MoreOfClaim
        data={data}
        lists={lists}
        edit={(about) => (
          <>
            {about === "General" && writeNarrative}
            {editButton(about)}
          </>
        )}
        attach={
          <Button
            icon="attach"
            {...blocks.save}
            {...(fresh.isNew && { why: "Save the new claim first." })}
            onPress={() => attach()}
          >
            Attachments
          </Button>
        }
      />
    </div>
  );
}
