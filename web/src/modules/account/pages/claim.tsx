// SPDX-License-Identifier: AGPL-3.0-or-later
// A claim: where it stands, what each procedure should bring, what insurance paid (docs/pages/claim.md). Enter Payment takes the place of
// the procedures, so nothing is hidden while one types.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { Link } from "../../../app/Link";
import { later } from "../../../app/later";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { isCancelled } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt } from "../../../app/saving";
import { useWhose } from "../../../app/whose";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import type { Key } from "../../../ui/grid/select";
import { Icon } from "../../../ui/Icon";
import { Mark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries, type MenuEntry, SplitButton } from "../../../ui/Menu";
import { dollars } from "../../../ui/money";
import { Empty, Failed, Loading, Locked } from "../../../ui/States";
import { AddStatus } from "../claims/AddStatus";
import styles from "../claims/Claim.module.css";
import { ClaimHead, MoreOfClaim, Payments, Procedures, StatusHistory } from "../claims/ClaimCards";
import { beginPayment, type Mode, type Payment } from "../claims/claim-payment";
import { claimRows, type Data } from "../claims/claim-rows";
import { resendChoices } from "../claims/claim-save";
import { claimBlocks, deleteQuestion, mainAction, splitProcedures, typeText } from "../claims/claim-state";
import { EditClaim } from "../claims/EditClaim";
import { EnterPayment, modeNames } from "../claims/EnterPayment";
import { FinalizePayment, wordsOf } from "../claims/FinalizePayment";
import { useClaim } from "../claims/OfClaim";
import { makingWith, useClaimSaves } from "../claims/saves";
import { Underpaid } from "../claims/Underpaid";
import { useFreshClaim } from "../claims/useFreshClaim";
import type { Lists } from "../lists";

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

const modeOf = { ByTotal: "byTotal", ByProcedure: "byProcedure", Supplemental: "supplemental" } as const;
const isOff = ({ needs, why }: Blocked) => Boolean(needs || why);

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
  const saves = useClaimSaves({ ClaimNum, ETag: Claim.ETag });
  const rows = useMemo(() => claimRows(data, lists), [data, lists]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const chosen = rows.filter((row) => selected.has(row.key)).map(({ of }) => of);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const blocks = claimBlocks(data, lists, rights, { today, isNew: makingWith(memory, ClaimNum) !== undefined });
  const isPreAuth = Claim.ClaimType === "PreAuth";
  // By procedure, as the amounts of most EOBs are; as a total where that is the only way.
  const usual: Mode = isOff(blocks.byProcedure) && !isOff(blocks.byTotal) ? "ByTotal" : "ByProcedure";
  // From the account one comes here to enter a payment: then that is open already.
  const [{ enter }, setAddress] = useAddress();
  const [payment, setPayment] = useState<Payment | null>(() => {
    if (enter !== "payment" || isOff(blocks[modeOf[usual]])) return null;
    const begun = beginPayment(usual, data, lists);
    return "payment" in begun ? begun.payment : null;
  });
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
      ? "Someone else changed this claim meanwhile. Nothing was saved; look at it and try again."
      : wordsOf(error);
    setMessage({ text, isDoubt: isInDoubt(error) });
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

  const pay = (mode: Mode) => {
    const begun = beginPayment(mode, data, lists, { chosen });
    if ("refusal" in begun) return tell({ kind: "info", text: begun.refusal });
    setMessage(null);
    setPayment(begun.payment);
  };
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
  const edit = () =>
    void open(<EditClaim ClaimNum={ClaimNum} isNew={fresh.isNew} onSaved={fresh.onSaved} onClose={close} />, {
      name: `edit claim ${ClaimNum}`,
    });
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

  const main = mainAction(data);
  const payModes = (isPreAuth ? ["ByProcedure"] : ["ByTotal", "ByProcedure", "Supplemental"]) as readonly Mode[];
  const payEntries = payModes.map((mode) => ({
    text: modeNames[mode],
    onSelect: () => pay(mode),
    ...blocks[modeOf[mode]],
  }));
  const notYet = (text: string): MenuEntry => ({ text, onSelect: () => {}, why: later });
  const send = () => void run("send", saves.send, "The claim was sent.");
  const more: MenuEntries = [
    ...(main === "pay" ? [] : payEntries.map((one) => ({ ...one, text: `Enter Payment: ${one.text}` }))),
    ...(main === "pay" && Claim.ClaimStatus === "P" ? [{ text: "Send", onSelect: send, ...blocks.send }] : []),
    { text: "Split Claim", onSelect: () => void split(), ...blocks.split },
    notYet("Ins Overpaid"),
    notYet("Ins Underpaid"),
    { text: "Finalize Payment", onSelect: () => finalize(false), ...blocks.finalize },
    "line",
    data.EraEtransNums.length > 0
      ? notYet("View ERA")
      : { text: "View ERA", onSelect: () => {}, why: "No ERA came for this claim." },
    "line",
    notYet("Label"),
    notYet("Preview"),
    notYet("History"),
    "line",
    { text: "Delete", onSelect: () => void remove(), isDanger: true, ...blocks.delete },
  ];
  const editButton = (about: string) => (
    <Button icon="edit" {...blocks.save} aria={{ "aria-label": `Edit ${about}` }} onPress={edit}>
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
              <Button icon="print" why={later}>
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
        <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
          {message.text}
        </Bar>
      )}
      <ClaimHead data={data} lists={lists} edit={editButton("Claim")} />
      {payment ? (
        <EnterPayment
          data={data}
          lists={lists}
          first={payment}
          blocks={{ ByTotal: blocks.byTotal, ByProcedure: blocks.byProcedure, Supplemental: blocks.supplemental }}
          chosen={chosen}
          onClose={endPayment}
          onSave={async (body) => {
            const saved = await saves.receive(body);
            if (!saved.ok) return isCancelled(saved.error) ? { saved } : { saved, text: wordsOf(saved.error) };
            endPayment();
            tell({ kind: "done", text: isPreAuth ? "The estimates were saved." : "The payment was saved." });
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
        <Payments data={data} lists={lists} actions={<Button why={later}>View EOB</Button>}>
          <Underpaid
            text={Claim.ReasonUnderPaid ?? ""}
            blocked={fresh.isNew ? { why: "Save the claim first." } : blocks.save}
            save={saves.save}
          />
        </Payments>
      </div>
      <MoreOfClaim data={data} edit={editButton} />
    </div>
  );
}
