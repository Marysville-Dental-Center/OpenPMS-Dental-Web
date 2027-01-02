// SPDX-License-Identifier: AGPL-3.0-or-later
// Card: charges one, gives back what was charged, voids it, or keeps a card for later. One panel for every card company. The number of a card is
// typed at the terminal or on the company's own page, never here.

import { type ReactNode, useEffect, useRef, useState } from "react";
import { currentSession } from "../../../api/client";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { isInDoubt } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import type { Day } from "../../../ui/dates";
import { CheckField, NoteField, RadioField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import type { Cents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { SignatureBox, type Stroke } from "../../../ui/SignatureBox";
import { Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { currency } from "../words";
import type { SavedCard } from "./cards";
import styles from "./cards.module.css";
import {
  companyNames,
  type Draft,
  insurerBody,
  isOnPage,
  isOpen,
  isWholeOnly,
  keepCardBody,
  type Original,
  outcomeOf,
  type Source,
  saleBody,
  servedBy,
  type Transaction,
  undoBody,
  type Way,
  waysOf,
} from "./charge";
import type { MayCharge } from "./openCharges";
import { jpegOf } from "./signature";
import { useCardRun } from "./useCardRun";

export type Task =
  /** `draft`: the payment as it stands on the page now, for a charge by this company, or why it can't be charged. */
  | { is: "sale"; amount: Cents; first?: number | null; draft: (by: Source) => Draft | string; mayCharge: MayCharge }
  /** A payer's card, for an insurance payment. */
  | { is: "insurer"; amount: Cents; carrier: string; day: Day }
  | { is: "undo"; Kind: "Refund" | "Void"; original: Original }
  | { is: "keep" };

const titles = { sale: "Card", insurer: "Card", Refund: "Return", Void: "Void", keep: "Add New Card" } as const;
const yesWords = { Refund: "Return", Void: "Void" } as const;
const kinds = { terminal: "Card on terminal", saved: "Saved card", page: "Type the card number" } as const;
const kindOrder = ["terminal", "saved", "page"] as const;
const kindsOfInsurer = ["terminal", "page"] as const;
const noWay = {
  terminal: "There is no terminal here that the server can reach.",
  saved: "There is no saved card that the server can charge.",
  page: "The card company has no page for it here.",
} as const;
const isWebAddress = (url: string) => url.startsWith("https://");

export function CardEntry({
  task,
  PatNum,
  ClinicNum,
  who,
  cards,
  lists,
  blocked = {},
  onBusy,
  onApproved,
  onLeftOpen,
  onClose,
}: {
  task: Task;
  PatNum: number;
  ClinicNum: number;
  /** "Ines Demo, payment of 12/31/2026" */
  who: string;
  cards: readonly SavedCard[];
  lists: Lists;
  blocked?: Blocked;
  /** While a card is charged, what stands on the page stays as it is. */
  onBusy?: (isBusy: boolean) => void;
  onApproved: (one: Transaction) => void;
  /** Nobody waits for it here any more, and it isn't settled. */
  onLeftOpen?: (one: Transaction) => void;
  onClose: () => void;
}) {
  const ask = useAsk();
  const capabilities = useApi("getCapabilities", {});
  const isSale = task.is === "sale" || task.is === "insurer";
  const kindsHere = task.is === "insurer" ? kindsOfInsurer : kindOrder;
  const terminals = useApi("listPayTerminals", { Query: { Limit: 1000 } }, { isOn: isSale });
  const [kind, setKind] = useState<Way["kind"] | null>(null);
  const [chosen, setChosen] = useState<Partial<Record<Way["kind"], string>>>(() =>
    task.is === "sale" && task.first ? { saved: `card ${task.first}` } : {},
  );
  const [savesCard, setSavesCard] = useState(false);
  const [amount, setAmount] = useState<Cents>(task.is === "undo" ? task.original.amount : 0);
  const [isWrong, setWrong] = useState(false);
  const [note, setNote] = useState("");
  const [ifApproved, setIfApproved] = useState<"Keep" | "Void">("Keep");
  const [isStopping, setStopping] = useState(false);
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  /** What was asked for, which is not to be read from fields that can change. */
  const [asked, setAsked] = useState<Cents>(0);
  const wasOpened = useRef(false);
  /** However somebody gets the page or its address, also with the middle button or the browser's menu: it can be paid on from then on. */
  const opens = () => {
    wasOpened.current = true;
  };

  const clinicName = (number: number) => lists.clinic(number)?.Abbr || "the practice's own";
  const { now, begin, stop, sign, again } = useCardRun({
    onApproved,
    mayCharge: async (whose) => task.is !== "sale" || task.mayCharge(whose, "card"),
    mayAsk: (other) =>
      ask({
        title: "Another clinic's account",
        text: `This goes to the card company's account of this clinic: ${clinicName(other)}. Go on?`,
        yes: "Go on",
      }),
  });
  const isBusy = now.is === "starting" || now.is === "waiting";
  useUnsaved(isBusy, {
    question: {
      title: "Leave while the card company is at work?",
      text: "Its answer isn't shown here any more.",
      yes: "Leave",
      no: "Stay",
    },
  });
  const say = useRef({ onBusy, onLeftOpen });
  say.current = { onBusy, onLeftOpen };
  const leftOpen = (now.is === "done" || now.is === "open") && isOpen(now.one) ? now.one : null;
  useEffect(() => {
    if (leftOpen) say.current.onLeftOpen?.(leftOpen);
  }, [leftOpen]);
  useEffect(() => say.current.onBusy?.(isBusy), [isBusy]);

  const served = servedBy(capabilities.data?.data.Parts ?? []);
  const ways = waysOf({ served, terminals: terminals.data?.data.Items ?? [], cards, lists, ClinicNum });
  const of = (which: Way["kind"]) => ways.filter((one) => one.kind === which);
  const wanted =
    kind ?? (chosen.saved && of("saved").length > 0 ? "saved" : kindsHere.find((one) => of(one).length > 0));
  const choices = wanted ? of(wanted) : [];
  const way = choices.find((one) => one.key === (wanted && chosen[wanted])) ?? choices[0];
  const isReady = capabilities.data !== undefined && (!isSale || !terminals.isPending);

  const canServe = isSale
    ? way !== undefined
    : task.is === "keep"
      ? served.waits && served.sources.has("EdgeExpressCNP")
      : task.is === "undo" &&
        served.sources.has(task.original.Source) &&
        (task.original.Source !== "XWeb" ||
          task.Kind === "Void" ||
          task.original.OriginalTransactionNum !== undefined ||
          // Of the patient portal: the server finds the card by X-Web's own answer.
          Boolean(task.original.OriginalTransactionID));
  const company = task.is === "undo" ? companyNames[task.original.Source] : "";
  const offered: Blocked = canServe
    ? blocked
    : { why: company ? `Use the Windows app for a payment by ${company}.` : "Use the Windows app for this." };
  const toCharge =
    task.is === "sale" || task.is === "insurer"
      ? task.amount
      : task.is === "undo" && task.Kind === "Void"
        ? task.original.amount
        : amount;

  const go = async () => {
    if (isBusy) return;
    setMessage(null);
    const ComputerName = `Web, ${currentSession()?.Workstation.Name ?? "a browser"}`;
    let body: Parameters<typeof begin>[0];
    if (task.is === "sale") {
      if (!way) return;
      const draft = task.draft(way.Source);
      if (typeof draft === "string") return setMessage({ text: draft, isDoubt: false });
      body = saleBody(way, { draft, amount: task.amount, served, ComputerName, savesCard });
    } else if (task.is === "insurer") {
      if (!way) return;
      const { carrier, day, amount: whole } = task;
      body = insurerBody(way, { ClinicNum, carrier, day, amount: whole, served, ComputerName });
    } else if (task.is === "keep") body = keepCardBody(PatNum, ClinicNum, served, ComputerName);
    else {
      const isTooMuch = task.Kind === "Refund" && (isWrong || amount <= 0 || amount > task.original.amount);
      if (isTooMuch)
        return setMessage({ text: `Enter an amount up to ${currency(task.original.amount)}.`, isDoubt: false });
      body = undoBody(task.Kind, task.original, { amount, served, ComputerName, note: note.trim() });
    }
    setAsked(toCharge);
    wasOpened.current = false;
    const fault = await begin(body);
    if (fault === null || isCancelled(fault)) return;
    const text = isInDoubt(fault)
      ? "No answer came. Nothing was sent to the card company yet; press it again."
      : typeof fault === "string"
        ? fault
        : wordsOf(fault);
    setMessage({ text, isDoubt: isInDoubt(fault) });
  };

  const one = now.is === "waiting" || now.is === "done" || now.is === "open" ? now.one : null;
  const halt = async () => {
    if (now.is !== "waiting" || isStopping) return;
    setStopping(true);
    setMessage(null);
    // A card that is only kept charges nothing, and PayConnect's page for it can't be left as one that may still be used.
    const isHarmless = now.one.Kind === "SaveCard" && now.one.Source === "PayConnect";
    const isInBrowser = wasOpened.current && !isHarmless;
    const How = !isOnPage(now.one) ? "StoppedWaiting" : isInBrowser ? "InBrowser" : "NotShown";
    const isPlain = now.one.Kind === "SaveCard" || now.one.Kind === "Void";
    const fault = await stop(How, isPlain ? "Keep" : ifApproved);
    setStopping(false);
    if (fault !== null)
      setMessage({
        text: isInDoubt(fault)
          ? "No answer came. If it is still approved, the payment is entered, and an alert says so."
          : wordsOf(fault),
        isDoubt: isInDoubt(fault),
      });
  };

  const title = task.is === "undo" ? titles[task.Kind] : titles[task.is];
  const head = (
    <div className={styles.amount}>
      <span>{task.is === "keep" ? "For later charges" : "Amount"}</span>
      {task.is !== "keep" && <strong>{currency(one ? asked : toCharge)}</strong>}
      <span>{who}</span>
    </div>
  );
  const frame = (children: ReactNode, buttons?: ReactNode) => (
    <Panel
      title={title}
      asksItself
      onClose={() => (now.is === "waiting" ? void halt() : now.is !== "starting" && onClose())}
      buttons={buttons}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {message.text}
          </Bar>
        )
      }
    >
      <div className={styles.stack}>
        {head}
        {children}
      </div>
    </Panel>
  );

  if (now.is === "waiting") {
    const { Page, Progress, Kind, Source } = now.one;
    const isAtTerminal = way?.kind === "terminal" && isSale;
    const url = Page && isWebAddress(Page.Url) ? Page.Url : null;
    const canVoid = Kind === "Sale" || Kind === "Refund";
    return frame(
      <>
        <div className={styles.wait} role="status">
          <div className={styles.ring} aria-hidden="true" />
          <strong>
            {Progress === "LookingUp"
              ? "Asking the card company how it ended"
              : isAtTerminal
                ? "Waiting for the card"
                : url
                  ? "Waiting for the card company's page"
                  : "Waiting for the card company"}
          </strong>
          <span className={styles.quiet}>
            {isAtTerminal
              ? `Terminal: ${way.text}. ${task.is === "insurer" ? "The card can be entered there now." : "The patient can hold the card to it now."}`
              : url
                ? "The number is typed on that page, in a tab of its own. Come back here afterwards."
                : companyNames[Source]}
          </span>
          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={opens}
              onAuxClick={opens}
              onContextMenu={opens}
              onDragStart={opens}
            >
              {`Open the page of ${companyNames[Source]}`}
            </a>
          )}
          {now.isSilent && <span>No answer from the server just now. It is asked again.</span>}
        </div>
        {canVoid && (
          <RadioField
            label="If you stop waiting and it is still approved"
            value={ifApproved}
            choices={[
              {
                value: "Keep" as const,
                text:
                  task.is === "insurer"
                    ? "Keep it, and tell us with an alert"
                    : "Enter the payment, and tell us with an alert",
              },
              { value: "Void" as const, text: "Void it, and tell us with an alert" },
            ]}
            onChange={setIfApproved}
          />
        )}
      </>,
      <Button busy={isStopping} onPress={() => void halt()}>
        Stop waiting
      </Button>,
    );
  }
  if (now.is === "done" || now.is === "open") {
    const isStill = now.is === "open" || now.one.State === "Sent";
    const outcome = isStill
      ? {
          kind: "warning" as const,
          title: "Its end isn't known yet",
          text: "Don't charge it again before it is. Card Transactions in Billing shows how it ends.",
        }
      : outcomeOf(now.one, asked);
    const canSign =
      served.signs &&
      now.is === "done" &&
      !now.isLeft &&
      now.one.State === "Approved" &&
      now.one.Source === "PayConnect" &&
      (now.one.Kind === "Sale" || now.one.Kind === "Refund") &&
      !now.one.IsSigned;
    const canTryAgain = !isStill && outcome.kind === "danger" && now.one.State !== "InDoubt";
    return frame(
      <>
        <Bar kind={outcome.kind === "good" ? "done" : outcome.kind}>
          <strong>{outcome.title}</strong>
          {outcome.text && <div>{outcome.text}</div>}
        </Bar>
        {now.one.IsTest && <p>This is the card company's test account: no money moves.</p>}
        {outcome.kind !== "good" && !canTryAgain && <Link to="/billing/card-transactions">Card Transactions</Link>}
        {canSign && <Sign one={now.one} onSign={sign} />}
        {now.one.IsSigned && <p>Signed.</p>}
      </>,
      <>
        <Button kind="primary" onPress={onClose}>
          Done
        </Button>
        {canTryAgain && <Button onPress={again}>Try again</Button>}
      </>,
    );
  }

  const label =
    task.is === "keep"
      ? "Open the card company's page"
      : `${isSale ? "Charge" : yesWords[task.Kind]} ${currency(toCharge)}`;
  return frame(
    !isReady ? (
      <Loading />
    ) : isSale ? (
      <>
        <RadioField
          label="How"
          value={wanted ?? null}
          choices={kindsHere.map((value) => ({
            value,
            text: kinds[value],
            why: of(value).length > 0 ? undefined : noWay[value],
          }))}
          onChange={setKind}
        />
        {wanted && choices.length > 0 && (
          <PickField
            label={wanted === "terminal" ? "Terminal" : wanted === "saved" ? "Credit Card" : "Card company"}
            value={way?.key ?? null}
            choices={choices.map(({ key, text, about }) => ({
              value: key,
              text,
              ...(about && { short: text, text: about }),
            }))}
            onChange={(key) => setChosen((before) => ({ ...before, ...(key && { [wanted]: key }) }))}
          />
        )}
        {wanted === "page" && (
          <p className={styles.quiet}>
            On the card company's own page, for a card by phone. No card number is typed here.
          </p>
        )}
        {task.is === "sale" && (wanted === "terminal" || wanted === "page") && (
          <CheckField label="Save card for later charges" checked={savesCard} onChange={setSavesCard} />
        )}
      </>
    ) : task.is === "undo" ? (
      <>
        {task.Kind === "Refund" && (
          <MoneyField
            label="Amount to return"
            value={amount}
            readOnly={isWholeOnly(task.original)}
            hint={isWholeOnly(task.original) ? "PaySimple gives back the whole payment." : undefined}
            onChange={(next, fault) => {
              setWrong(fault !== null);
              setAmount(next ?? 0);
            }}
          />
        )}
        <p className={styles.quiet}>
          {task.Kind === "Void"
            ? "The whole charge is taken back. That goes only until the card company has settled it, mostly on the same day."
            : "The money goes back to the card that was charged, as a payment of its own."}
        </p>
        <NoteField kind="FinancialNotes" label="Note" value={note} onChange={setNote} />
      </>
    ) : (
      <p>The number is typed on the card company's own page. Nothing is charged.</p>
    ),
    <>
      <Button
        kind={task.is === "undo" && task.Kind === "Void" ? "danger" : "primary"}
        busy={now.is === "starting" || !isReady}
        {...(isReady ? offered : {})}
        onPress={() => void go()}
      >
        {label}
      </Button>
      <Button onPress={onClose}>Cancel</Button>
    </>,
  );
}

/** PayConnect takes the signature to its receipt. It is passed on and kept nowhere. Nobody has to sign. */
function Sign({ one, onSign }: { one: Transaction; onSign: (one: Transaction, picture: string) => Promise<unknown> }) {
  const [strokes, setStrokes] = useState<readonly Stroke[]>([]);
  const [isSending, setSending] = useState(false);
  const [fault, setFault] = useState("");
  const send = async () => {
    setSending(true);
    setFault("");
    const why = await onSign(one, jpegOf(strokes));
    setSending(false);
    if (why !== null) setFault(`The signature did not arrive. The charge stands. ${wordsOf(why)}`);
  };
  return (
    <>
      <SignatureBox label="Signature" strokes={strokes} onChange={setStrokes} />
      {fault && <Bar kind="warning">{fault}</Bar>}
      <div>
        <Button
          busy={isSending}
          {...(strokes.length === 0 && { why: "Nobody has signed yet." })}
          onPress={() => void send()}
        >
          Send signature
        </Button>
      </div>
    </>
  );
}
