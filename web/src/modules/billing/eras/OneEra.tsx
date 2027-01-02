// SPDX-License-Identifier: AGPL-3.0-or-later
// One ERA: what the payment consists of, its claims with how far each is, and the next step.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { ask } from "../../../api/client";
import { otherText, useBegun } from "../../../app/begun";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { narrow, upright, useMedia } from "../../../app/useMedia";
import { useIsAnothers } from "../../../app/whosePage";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, Facts, PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import { NoteField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { type MarkKind, Status } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { showMoney } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import styles from "../Billing.module.css";
import { withoutSignIn } from "../claims/message";
import type { Words } from "../lists";
import { Trouble, useGo, useGoToAccount, wordsFor } from "../parts";
import { useOpened } from "../useOpened";
import { Finishing } from "./AskedBefore";
import { amountText, centsOf } from "./amounts";
import { Table } from "./EraClaimDetails";
import * as rules from "./era";
import { statusText } from "./list";
import { isAllOnPayments, useEraSteps } from "./useEraSteps";
import { missingToPost } from "./usePosting";

export function OneEra({ EtransNum, set, words }: { EtransNum: number; set: string | undefined; words: Words }) {
  const memory = useQueryClient();
  const inputs = useMemo(
    () => ({ Path: { EtransNum }, Query: { Parts: ["Sums" as const], ...(set && { TransactionSet: set }) } }),
    [EtransNum, set],
  );
  const opening = useOpened("getEraEdit", inputs);
  const answer = useApi("getEraEdit", inputs, { isOn: opening.isDone });
  const era = answer.data?.data;
  const error = opening.error ?? (era ? null : answer.error);
  const reread = async (FindFor: readonly number[] = []) => {
    if (FindFor.length === 0) return (await answer.refetch()).data?.data;
    // Nothing is stored by looking, so this answer isn't the one to keep.
    return (await ask("getEraEdit", { ...inputs, Query: { ...inputs.Query, FindFor: [...FindFor] } })).data;
  };
  // The audit trail has that the ERA was left. There is nobody any more to tell when that doesn't work.
  const isDeleted = useRef(false);
  const isOpened = opening.isDone;
  const isAnothers = useIsAnothers();
  useEffect(() => {
    if (!isOpened) return;
    return () => {
      // It is said by the one who had it open.
      if (!isDeleted.current && !isAnothers())
        ask("updateEtransNote", { Path: { EtransNum }, Body: { EraWindowClosed: true } }).catch(() => {});
    };
  }, [isOpened, EtransNum, isAnothers]);
  if (error) return <Trouble error={error} onRetry={opening.error ? opening.retry : () => void answer.refetch()} />;
  if (!era) return <Loading>Loading the ERA</Loading>;
  if (!era.Message) return <Choose era={era} EtransNum={EtransNum} />;
  return (
    <Shown
      key={EtransNum}
      era={era}
      message={era.Message}
      EtransNum={EtransNum}
      set={set}
      words={words}
      reread={reread}
      onDeleted={() => {
        isDeleted.current = true;
        memory.removeQueries({ queryKey: ["getEraEdit", inputs] });
      }}
    />
  );
}

/** A file with several payments: which of them it is. */
function Choose({ era, EtransNum }: { era: rules.Era; EtransNum: number }) {
  const go = useGo();
  return (
    <div className={styles.page}>
      <PageHead title="Which payment?" />
      <p>{era.ChoicesWords ?? "This message has several payments. Choose the one to open."}</p>
      <div className={styles.stack}>
        {era.Choices.map((one) => (
          <Card key={one.TransactionSet} title={`${one.PayerName}, ${amountText(one, "Amount")}`}>
            <Facts
              facts={[
                { name: "Check or trace number", value: one.TraceNumber },
                { name: "Paid to", value: one.PayeeName },
                { name: "Patients", value: one.Patients.map(rules.nameText).join("; ") },
              ]}
            />
            <div className={styles.row}>
              <Button onPress={() => go(`/insurance/eras?era=${EtransNum}&set=${one.TransactionSet}`)}>Open</Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

const entered: Record<rules.Entered, { text: string; kind: MarkKind }> = {
  yes: { text: "Yes", kind: "good" },
  no: { text: "No", kind: "plain" },
  part: { text: "In part", kind: "attention" },
  maybe: { text: "Look", kind: "attention" },
  detached: { text: "N/A", kind: "plain" },
  unmatched: { text: "No match", kind: "danger" },
};

/**
 * Looked at where the server would finalize it: the button is closed when a new payment would have nothing on it. Of an ERA that counts as finalized all
 * claims would be read, as nothing is left on any: that waits until somebody presses the button.
 */
function useIsNothingLeft(era: rules.Era, claims: readonly rules.EraClaim[]): boolean {
  const { missing } = useRights();
  const [found, setFound] = useState<{ of: unknown; is: boolean }>();
  const isOpen = !rules.saysAllOnPayments(era) && rules.finalizeOff(era) === null && !rules.countsAsFinalized(era);
  // biome-ignore lint/correctness/useExhaustiveDependencies: what somebody may do stays as it is while the page is open
  useEffect(() => {
    let isGone = false;
    if (isOpen)
      void isAllOnPayments(claims, missing).then((is) => {
        if (!isGone) setFound({ of: claims, is: is === true });
      });
    return () => {
      isGone = true;
    };
  }, [isOpen, claims]);
  return isOpen && found?.of === claims && found.is;
}

function Shown({
  era,
  message,
  EtransNum,
  set,
  words,
  reread,
  onDeleted,
}: {
  era: rules.Era;
  message: rules.Message;
  EtransNum: number;
  set: string | undefined;
  words: Words;
  reread: (FindFor?: readonly number[]) => Promise<rules.Era | undefined>;
  onDeleted: () => void;
}) {
  const today = useToday();
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const steps = useEraSteps({ EtransNum, TransactionSet: set, words, reread, onDeleted });
  const status = era.Summary?.Status;
  const isNothingLeft = useIsNothingLeft(era, message.Claims);
  const finalizeOff = rules.finalizeOff(era) ?? (isNothingLeft ? rules.nothingToFinalize : null);
  const needsToPost = missingToPost(missing, today, words.isOn("ShowAutoDeposit"));
  const postOff = rules.autoProcessOff(era);
  const unread = rules.unreadOf(message);
  const showRaw = async () => {
    const num = era.Etrans.EtransMessageTextNum;
    if (!num) return;
    const text = await ask("getEtransMessageText", { Path: { EtransMessageTextNum: num } }).catch(() => null);
    const shown = text ? withoutSignIn(text.data.MessageText ?? "") : "The message can't be read just now.";
    await open(
      <Panel title="Raw Message" isWide onClose={close}>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long text is scrolled with the keys */}
        <section className={styles.message} aria-label="The message as it came" tabIndex={0}>
          <pre>{shown}</pre>
        </section>
      </Panel>,
    );
  };
  return (
    <div className={`${styles.page} ${styles.long}`}>
      <PageHead
        title={`ERA, ${message.Payer.Name}`}
        about={[message.TraceNumber, shortDate(message.DateEffective)].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button
              busy={steps.busy === "auto"}
              onPress={() => void steps.post()}
              {...(postOff ? { why: postOff } : needsToPost)}
            >
              Auto Process
            </Button>
            <Button
              kind="primary"
              busy={steps.busy === "finalize"}
              onPress={() => void steps.finish(era)}
              {...(finalizeOff ? { why: finalizeOff } : missing("InsPayCreate", { day: today }))}
            >
              Finalize Payment
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                { text: "Raw Message", onSelect: () => void showRaw() },
                "line",
                {
                  text: "Delete",
                  icon: "delete",
                  isDanger: true,
                  onSelect: () => void steps.remove(era),
                  ...(rules.deleteOff(era) && { why: rules.deleteOff(era) ?? "" }),
                },
              ]}
            >
              More for this ERA
            </MenuButton>
          </>
        }
      >
        {statusText(status) && (
          <Status kind={status === "Partial" ? "attention" : status === "Unprocessed" ? "danger" : "good"}>
            {statusText(status)}
          </Status>
        )}
      </PageHead>
      {steps.wrong && (
        <Bar kind="warning" onClose={() => steps.setWrong(null)}>
          <span className={styles.words}>{steps.wrong}</span>
        </Bar>
      )}
      {unread.length > 0 && (
        <Bar kind="warning">
          <ul className={styles.lines}>
            {unread.slice(0, 4).map((text) => (
              <li key={text}>{text}</li>
            ))}
            {unread.length > 4 && <li>{`And ${unread.length - 4} more.`}</li>}
          </ul>
        </Bar>
      )}
      <Finishing era={era} claims={message.Claims} words={words} reread={reread} />
      <Payment era={era} message={message} onSaved={() => void reread()} />
      <Claims era={era} message={message} words={words} steps={steps} />
      {message.ProviderAdjustments.length > 0 && (
        <Card title="Provider Adjustments" isFlush>
          <Table
            label="Adjustments beside the claims"
            mayScroll
            heads={[
              { text: "NPI" },
              { text: "FiscalPeriod" },
              { text: "Reason" },
              { text: "ReasonCode" },
              { text: "RefIdent" },
              { text: "AdjAmt", isAmount: true },
            ]}
            rows={message.ProviderAdjustments.map((one, at) => ({
              key: at,
              cells: [
                one.Npi,
                shortDate(one.DateFiscalPeriod),
                one.Reason.Descript ?? "",
                one.Reason.Code,
                one.Reference,
                amountText(one, "Amount"),
              ],
            }))}
          />
        </Card>
      )}
      <p className={styles.quiet}>Printing an ERA isn't here yet. Use the Windows app for it.</p>
    </div>
  );
}

const Figures = ({ of, isSmall }: { of: readonly (readonly [string, string])[]; isSmall?: boolean }) => (
  <dl className={isSmall ? styles.small : undefined}>
    {of.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value || "–"}</dd>
      </div>
    ))}
  </dl>
);

/** The sums that must agree, and below them who paid and how. */
function Payment({ era, message, onSaved }: { era: rules.Era; message: rules.Message; onSaved: () => void }) {
  const [isOpen, setOpen] = useState(false);
  const { claims, adjustments, calculated, payment, isEven } = rules.balanceOf(message);
  const { Payer, Payee } = message;
  return (
    <Card title="Payment">
      <div className={styles.figures}>
        <Figures
          of={[
            ["Claim InsPaid Sum", showMoney(claims)],
            ["− Prov AdjAmt Sum", showMoney(adjustments)],
            ["= Pay Amount Calc", showMoney(calculated)],
            ["Payment Amount", showMoney(payment)],
          ]}
        />
        <Status kind={isEven ? "good" : "attention"}>
          {isEven === null ? "Can't be told" : isEven ? "In balance" : "Not in balance"}
        </Status>
      </div>
      <div className={styles.figures}>
        <Figures
          isSmall
          of={[
            ["Payment Method", message.Method.Descript ?? message.Method.Code],
            ["Trans Handling", message.Handling.Descript ?? message.Handling.Code],
            ["Payer ID", Payer.Number],
            ["Payer Contact", rules.contactOf(message)],
            [`Payee ${Payee.NumberKind}`.trim(), Payee.Number],
            ["Note", (era.Etrans.Note ?? "").split("\n")[0] ?? ""],
          ]}
        />
        <Button kind="subtle" aria={{ "aria-expanded": isOpen }} onPress={() => setOpen(!isOpen)}>
          {isOpen ? "Show less" : "Show all, edit the note"}
        </Button>
      </div>
      {/* It stays when it is closed, and with it a note that isn't saved. */}
      <div className={styles.sides} hidden={!isOpen}>
        <Facts
          facts={[
            { name: "Payer", value: Payer.Name },
            {
              name: "Payer Address",
              value: [Payer.Address, Payer.City, Payer.State, Payer.Zip].filter(Boolean).join(", "),
            },
            ...Payer.Contacts.map(({ Kind, Text }) => ({ name: `Contact, ${Kind.toLowerCase()}`, value: Text })),
            { name: "Payee", value: Payee.Name },
            { name: "Account ending", value: message.AccountDigits },
          ]}
        />
        <Note era={era} onSaved={onSaved} />
      </div>
    </Card>
  );
}

function Note({ era, onSaved }: { era: rules.Era; onSaved: () => void }) {
  const stored = era.Etrans.Note ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const { from, first, refused } = useBegun(typed !== null, { Note: stored, ETag: era.Etrans.ETag });
  const isChanged = typed !== null && typed !== from.Note;
  useUnsaved(isChanged);
  const { save, isSaving } = useSave("updateEtransNote");
  const tell = useTell();
  const keep = async () => {
    if (!isChanged) return;
    const saved = await save(
      { Path: { EtransNum: era.Etrans.EtransNum ?? 0 }, Body: { Note: typed } },
      { etag: from.ETag },
    );
    onSaved();
    if (!saved.ok) {
      refused(saved.error);
      return setWrong(wordsFor(saved.error));
    }
    setWrong(null);
    setTyped(null);
    tell({ kind: "done", text: "The note is saved." });
  };
  return (
    <div className={styles.stack}>
      <NoteField
        label="Note"
        rows={3}
        value={typed ?? stored}
        onChange={setTyped}
        fault={wrong}
        hint={typed !== null && stored !== first.Note ? otherText(stored) : undefined}
      />
      {isChanged && (
        <Button busy={isSaving} onPress={() => void keep()}>
          Save Note
        </Button>
      )}
    </div>
  );
}

const claimKey = ({ ClpSegmentIndex }: rules.EraClaim) => ClpSegmentIndex;

function Claims({
  era,
  message,
  words,
  steps,
}: {
  era: rules.Era;
  message: rules.Message;
  words: Words;
  steps: ReturnType<typeof useEraSteps>;
}) {
  // A claim keeps its place while the page is open, also when its state changes.
  const places = useRef(message.Claims.map(claimKey));
  const claims = useMemo(() => rules.inOrder(message.Claims, places.current), [message.Claims]);
  // Once somebody has marked the ERA as finished, what isn't on its claims is known.
  const toLook = useMemo(() => (era.Finished ? [] : claims), [era.Finished, claims]);
  const { lists } = useLists("DisplayFields");
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const goToAccount = useGoToAccount();
  const { missing } = useRights();
  const columns = useMemo(() => {
    const setUp = (lists?.DisplayFields ?? [])
      .filter(({ Category }) => Category === "ERA")
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder);
    const titles = new Map(setUp.map((one) => [one.InternalName, one.Description]));
    return rules
      .columnsOf(setUp.map(({ InternalName }) => InternalName))
      .map((name) => columnOf(name, titles.get(name) || name, claims, { isNarrow, isUpright, toLook }));
  }, [lists, claims, toLook, isNarrow, isUpright]);
  const short = rules.linesToLook(toLook);
  const entriesFor = (marked: readonly rules.EraClaim[]): MenuEntries => {
    const [one] = marked;
    return [
      ...(one && marked.length === 1
        ? [
            {
              text: openWords[rules.openingOf(one)],
              icon: "open" as const,
              keys: "Enter",
              onSelect: () => void steps.take(one, era),
            },
            { text: "EOB Details", onSelect: () => steps.showDetails(one) },
            {
              text: "Go to Account",
              icon: "account" as const,
              onSelect: () => goToAccount(one.Claim?.PatNum ?? null),
              ...(one.Claim ? missing("AccountModule") : { why: "No claim is matched." }),
            },
            {
              text: "Add Tracking Status",
              onSelect: () => void steps.track(one, message.Claims),
              ...missing("UpdateCustomTracking"),
            },
            "line" as const,
          ]
        : []),
      { text: "Detach Claim", onSelect: () => void steps.detach(marked) },
      { text: "Find Claim Match", onSelect: () => void steps.findAgain(marked) },
    ];
  };
  return (
    <Card
      title="Claims Paid"
      isFlush
      actions={<span className={styles.quiet}>{rules.stepsText(rules.stepsOf(claims))}</span>}
    >
      {short.length > 0 && (
        <Bar kind="warning">
          <ul className={styles.lines}>
            {short.slice(0, 4).map((text) => (
              <li key={text}>{text}</li>
            ))}
            {short.length > 4 && <li>{`And ${short.length - 4} more, marked "look".`}</li>}
          </ul>
        </Bar>
      )}
      <div className={styles.inCard} aria-busy={!words}>
        <Grid
          label="Claims Paid"
          rows={claims}
          columns={columns}
          rowKey={claimKey}
          selection="many"
          startsCompact
          onOpen={(claim) => void steps.take(claim, era)}
          menu={entriesFor}
          actions={(marked) => (
            <>
              <Button onPress={() => void steps.detach(marked)}>Detach Claim</Button>
              <Button onPress={() => void steps.findAgain(marked)}>Find Claim Matches</Button>
            </>
          )}
          empty="This payment has no claims."
        />
      </div>
    </Card>
  );
}

const openWords = { pick: "Pick the claim", payment: "Enter the payment", claim: "Edit Claim" } as const;

const moneyColumns: Partial<
  Record<rules.Column, "Fee" | "Paid" | "PatientPortion" | "Deductible" | "Writeoff" | "Allowed">
> = {
  ClaimFee: "Fee",
  InsPaid: "Paid",
  PatPort: "PatientPortion",
  Deduct: "Deductible",
  Writeoff: "Writeoff",
  Allowed: "Allowed",
};
const textOf: Partial<Record<rules.Column, (claim: rules.EraClaim) => string>> = {
  Patient: ({ Patient }) => rules.nameText(Patient),
  DateService: rules.datesText,
  "Claim Identifier": ({ ControlNumber }) => ControlNumber,
  "Payor Control#": ({ PayerControlNumber }) => PayerControlNumber,
  Status: ({ Status: { Code, Descript } }) => Descript ?? Code,
  "Subscriber ID": ({ Subscriber, Patient }) => Subscriber.SubscriberId || Patient.SubscriberId,
  "Matched Claim": ({ MatchKind, Claim }) =>
    MatchKind === "Detached" ? "Detached" : Claim ? shortDate(Claim.DateService) : "",
};
const widths: Partial<Record<rules.Column, number>> = {
  DateService: 84,
  "Claim Identifier": 92,
  "Payor Control#": 92,
  Status: 130,
  "Subscriber ID": 92,
};
/** What goes first when there is little room. */
const lessNeeded: readonly rules.Column[] = ["Payor Control#", "Status", "Subscriber ID"];
const leastNeeded: readonly rules.Column[] = ["Claim Identifier", "PatPort", "Deduct", "Writeoff"];

function stateOf(claims: readonly rules.EraClaim[], claim: rules.EraClaim): { text: string; kind: MarkKind } {
  const state = entered[rules.enteredOf(claim)];
  if (rules.notOnClaim(claims, claim) || (state === entered.no && rules.onClaimBefore(claim) !== null))
    return { text: `${state.text}, look`, kind: "attention" };
  return state;
}

function columnOf(
  name: rules.Column,
  head: string,
  claims: readonly rules.EraClaim[],
  { isNarrow, isUpright, toLook }: { isNarrow: boolean; isUpright: boolean; toLook: readonly rules.EraClaim[] },
): Column<rules.EraClaim> {
  const money = moneyColumns[name];
  const isAway = (isNarrow && lessNeeded.includes(name)) || (isUpright && leastNeeded.includes(name));
  const shared = { id: name, head, ...(isAway && { isExtra: true }) };
  if (name === "Recd")
    return {
      ...shared,
      width: 88,
      text: (claim) => stateOf(toLook, claim).text,
      show: (claim) => {
        const { text, kind } = stateOf(toLook, claim);
        return kind === "plain" ? text : <Status kind={kind}>{text}</Status>;
      },
      hint: (claim) => rules.enteredHint(claim) || undefined,
    };
  if (money)
    return {
      ...shared,
      width: 74,
      align: "right",
      text: (claim) => amountText(claim, money),
      sortBy: (claim) => centsOf(claim, money),
      ...(money !== "Allowed" && { total: rules.totalText(claims, money) }),
    };
  return {
    ...shared,
    width: widths[name] ?? 120,
    ...(name === "Patient" && {
      grow: 1,
      look: () => ({ isBold: true }),
      total: `${claims.length} ${claims.length === 1 ? "claim" : "claims"}`,
    }),
    text: textOf[name] ?? (() => ""),
  };
}
