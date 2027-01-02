// SPDX-License-Identifier: AGPL-3.0-or-later
// A payment plan on its page. A new one is made in two steps, what it is for and its terms; a stored one shows how far it is. What it charges,
// and when, is worked out by the API alone: for terms that aren't saved yet the page shows no charges.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { later } from "../../../app/later";
import { useTell } from "../../../app/notice";
import { changedText, maybeOwnText } from "../../../app/ownSave";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { isCancelled } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, type OwnSave, ownSaveOf } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { Icon } from "../../../ui/Icon";
import { useKeys } from "../../../ui/keys";
import { Mark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { showMoney } from "../../../ui/money";
import accountStyles from "../Account.module.css";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import styles from "../payments/Payment.module.css";
import { cents, currency, date, nameLF } from "../words";
import { NextCharge } from "./ChargePanel";
import { nextCharge } from "./charge";
import own from "./Plan.module.css";
import { PlanStanding } from "./PlanStanding";
import { Production } from "./Production";
import {
  addableRows,
  completedOf,
  itemKey,
  type PlanRow,
  type ProductionRow,
  productionRows,
  signatureText,
  storedItems,
} from "./plan-rows";
import { Schedule } from "./Schedule";
import { usePlanSaves } from "./saves";
import { openPart, partlyPaidText } from "./standing";
import { Templates, TermsFields } from "./TermsFields";
import {
  closeQuestion,
  deletePlanQuestion,
  frequencies,
  interestStart,
  newTerms,
  planBody,
  principalOf,
  removeQuestion,
  storedTerms,
  type Terms,
  termsFaults,
} from "./terms";
import { useCharges } from "./useCharges";
import type { PlanWindow } from "./usePlanWindow";

const inCollections =
  "The guarantor of this family has been sent to TSI for a past due balance. Make this plan in the Windows app for now: it also suspends the account there.";

export function PlanForm({
  begun,
  window,
  lists,
  isNewer,
  onShowNewer,
  onChanged,
}: {
  /** As it was when one began: what is saved goes with its version. */
  begun: PlanWindow;
  /** As it is now. */
  window: PlanWindow;
  lists: Lists;
  /** Somebody else has saved it since. */
  isNewer: boolean;
  onShowNewer: () => void;
  onChanged: (isChanged: boolean) => void;
}) {
  const { PayPlan: stored, PatNum, WholeETag } = begun;
  const PayPlanNum = stored?.PayPlanNum ?? 0;
  const today = useToday();
  const router = useRouter();
  const ask = useAsk();
  const panel = useSidePanel();
  const tell = useTell();
  const { missing } = useRights();
  const saves = usePlanSaves();
  const account = `/patients/${PatNum}/account`;
  const isClosed = stored?.IsClosed === true;
  /** From an ortho case: its number, and its completed procedures. */
  const [{ ortho, procs }] = useAddress();

  const people = useMemo(() => new Map(window.Patients.map((one) => [one.PatNum, one])), [window.Patients]);
  const [begunTerms] = useState<Terms>(() =>
    stored ? storedTerms(stored) : newTerms(today, people.get(PatNum)?.Guarantor ?? PatNum),
  );
  const [begunItems] = useState(() => storedItems(begun));
  const [terms, setTerms] = useState(begunTerms);
  const [items, setItems] = useState(begunItems);
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [isTyping, setTyping] = useState(!stored);
  const [isChoosing, setChoosing] = useState(!stored);
  const [message, setMessage] = useState<{ texts: readonly string[]; isDoubt: boolean } | null>(null);
  /** The answer to one's own save got lost: a newer plan is then probably one's own. */
  const [ownSave, setOwnSave] = useState<OwnSave>(null);
  const [busy, setBusy] = useState<"save" | "other" | null>(null);
  const [end, setEnd] = useState<{ address: string | null } | null>(null);

  const isChanged = end === null && (terms !== begunTerms || items !== begunItems || wrong.size > 0);
  useUnsaved(isChanged);
  const say = useRef(onChanged);
  say.current = onChanged;
  useEffect(() => say.current(isChanged), [isChanged]);
  useEffect(() => {
    if (end?.address) router.history.replace(end.address);
  }, [end, router]);

  // What is due by today and not charged yet is charged when the plan opens, once.
  const isIssued = useRef(false);
  const [isLate, setLate] = useState(false);
  useEffect(() => {
    if (!begun.ChargesDue || begun.IsUnfinished || !PayPlanNum || isIssued.current) return;
    isIssued.current = true;
    void saves.issue(PayPlanNum).then((issued) => setLate(!issued.ok));
  }, [begun, PayPlanNum, saves]);

  // ---- Production -----------------------------------------------------------------------------------------------------------------------

  const open = useApi(
    "getAccountCharges",
    { Path: { PatNum }, Query: { Transfer: true, Planned: true, Unattached: true, Offsetting: false } },
    { isOn: isChoosing },
  );
  const onPlan = useMemo(() => productionRows(window, lists), [window, lists]);
  const rows = useMemo(
    () => [
      ...onPlan,
      ...addableRows(PatNum, open.data?.data.Charges ?? [], new Set(onPlan.map((one) => one.key)), lists),
    ],
    [onPlan, PatNum, open.data, lists],
  );

  // For an ortho case: what of it is completed is on the plan from the beginning, as far as it is on no other.
  const isFilled = useRef(false);
  useEffect(() => {
    if (stored || isFilled.current || !open.data) return;
    isFilled.current = true;
    const wanted = new Set((procs ?? "").split(",").map(Number));
    const some = rows.filter(({ item }) => item.LinkType === "Procedure" && wanted.has(item.FKey));
    if (some.length > 0) setItems((now) => [...now, ...some.map(({ item }) => item)]);
  }, [stored, open.data, procs, rows]);

  // ---- What may be done -----------------------------------------------------------------------------------------------------------------

  const edit: Blocked = missing("PayPlanEdit");
  const isOff = ({ needs, why }: Blocked) => Boolean(needs || why);
  const firstOf = (...all: readonly (Blocked | false | undefined)[]): Blocked =>
    all.find((one): one is Blocked => Boolean(one) && isOff(one as Blocked)) ?? {};
  const noSave = firstOf(
    edit,
    begun.IsUnfinished && { why: "A save of this plan isn't finished yet. It can be changed when it is." },
    !stored && begun.IsGuarantorInCollections && { why: inCollections },
    isNewer &&
      ownSave !== "lost" && {
        why: ownSave ? "This plan has changed since you opened it." : "Someone else changed this plan meanwhile.",
      },
  );
  const noChange = firstOf(noSave, isClosed && { why: "The plan is closed. Reopen it first." });
  const noProduction = firstOf(noChange, terms.isLocked && { why: "The plan is locked." });
  const noUnlock = firstOf(missing("PayPlanUnlock"));
  const unsaved = isChanged && { why: "Save the plan first." };

  const change = (more: Partial<Terms>) => {
    setMessage(null);
    setTerms((now) => ({ ...now, ...more }));
  };
  const note = (field: string, fault: string | null) =>
    setWrong((before) => {
      if (before.has(field) === (fault !== null)) return before;
      const next = new Set(before);
      if (fault === null) next.delete(field);
      else next.add(field);
      return next;
    });
  const failed = (error: unknown) => {
    if (isCancelled(error)) return setMessage(null);
    const isOld = error instanceof ApiError && error.status === 412;
    if (isOld) saves.reread();
    const mayBe = ownSaveOf(error);
    setOwnSave(mayBe);
    // The bar says it, with the way to what is stored.
    if (mayBe === "maybe" && isNewer) return setMessage(null);
    setMessage({
      texts: [
        isOld
          ? changedText(error, "This plan", "Someone else changed this plan meanwhile. What you typed is not saved.")
          : wordsOf(error),
      ],
      isDoubt: isInDoubt(error),
    });
  };
  /** One thing at a time. */
  const during = async (what: "save" | "other", act: () => Promise<void>) => {
    if (busy) return;
    setMessage(null);
    setBusy(what);
    await act();
    setBusy(null);
  };

  const send = (more: { Close?: true; IsClosed?: false } = {}) =>
    during("save", async () => {
      const faults = wrong.size > 0 ? ["Please fix data entry errors."] : termsFaults(terms, items, lists, { today });
      // Opening it again changes nothing else, so its old terms don't matter.
      if (faults.length > 0 && more.IsClosed !== false) return setMessage({ texts: faults, isDoubt: false });
      const saved = await saves.save({ ...planBody({ PatNum, stored }, terms, items), ...more }, WholeETag);
      if (!saved.ok) return failed(saved.error);
      tell({ kind: "done", text: more.Close ? "The payment plan was closed." : "Payment plan saved." });
      const made = saved.data.PayPlan.PayPlanNum;
      const back = Number(ortho) > 0 && `/patients/${PatNum}/ortho-case?case=${Number(ortho)}&plan=${made}`;
      setEnd({ address: stored ? null : back || `/payment-plans/${made}` });
    });
  const closePlan = async () => {
    if (await ask({ title: "Close this payment plan?", text: closeQuestion, yes: "Close Plan", isCareful: true }))
      await send({ Close: true });
  };
  const remove = async () => {
    if (
      !WholeETag ||
      !(await ask({ title: "Delete payment plan?", text: deletePlanQuestion, yes: "Delete", isDanger: true }))
    )
      return;
    await during("other", async () => {
      const gone = await saves.remove(PayPlanNum, WholeETag);
      if (!gone.ok) return failed(gone.error);
      tell({ kind: "done", text: "The payment plan was deleted." });
      setEnd({ address: account });
    });
  };
  const takeOff = async ({ item, text }: ProductionRow) => {
    if (!WholeETag || !(await ask({ title: `Remove ${text}?`, text: removeQuestion, yes: "Remove", isDanger: true })))
      return;
    await during("other", async () => {
      const gone = await saves.takeOff(PayPlanNum, [item.PayPlanLinkNum], WholeETag);
      if (!gone.ok) return failed(gone.error);
      if (gone.data.NotRemoved.length > 0)
        setMessage({
          texts: [
            "Some production was not able to be removed due to having patient payments attached. Remove those first.",
          ],
          isDoubt: false,
        });
    });
  };
  const charges = useCharges(lists);
  const { Standing } = window;
  const removeCharge = ({ date: day, due, PayPlanChargeNums }: PlanRow) =>
    during("other", async () => {
      // What is paid in full stays; of what is paid in part the question says how much.
      const open = Standing && openPart(Standing, PayPlanChargeNums, window.Charges);
      const isSome = open !== undefined && open !== null && open.numbers.length < PayPlanChargeNums.length;
      const about = [
        isSome
          ? `What is paid in full of the charge on ${day} stays, and the rest is deleted.`
          : `The charge of ${currency(due)} on ${day} is deleted.`,
        "The payments to come take its amount, so the plan lasts longer.",
        open && open.paid > 0 && partlyPaidText(open.paid),
      ]
        .filter(Boolean)
        .join(" ");
      await charges.remove(
        (open?.numbers ?? PayPlanChargeNums).map((PayPlanChargeNum) => ({ PayPlanNum, PayPlanChargeNum })),
        { about, shown: WholeETag, ...(open && open.paid > 0 && { isPartlyPaid: true }) },
      );
    });
  const next = nextCharge(window);
  const addCharge = () => {
    if (!next) return setMessage({ texts: ["No more charges can be created."], isDoubt: false });
    const given = { PayPlanNum, lists, window: begun, charge: next, onClose: panel.close };
    void panel.open(<NextCharge {...given} />, { name: `next charge ${PayPlanNum}` });
  };
  useKeys([{ keys: "Ctrl+S", does: "Save", run: () => void (!isOff(noChange) && (isChanged || !stored) && send()) }]);

  // ---- On the screen --------------------------------------------------------------------------------------------------------------------

  const nameOf = (number: number | null | undefined) =>
    nameLF(people.get(number ?? 0)) || (number ? `Patient ${number}` : "None");
  const isPaid = window.Splits.length > 0;
  const hasCharges = window.Charges.length > 0;
  const { Figures } = window;
  const signature = signatureText(window.Signature);
  const more: MenuEntries = [
    { text: "Sign and Print", onSelect: () => {}, why: later },
    {
      text: "Add Charge",
      onSelect: addCharge,
      ...firstOf(noChange, isClosed && { why: "The plan is closed. Reopen it first." }, unsaved),
    },
    "line",
    ...(begunTerms.isLocked
      ? [
          {
            text: "Unlock",
            onSelect: () => {
              change({ isLocked: false });
              setTyping(true);
            },
            ...firstOf(noChange, noUnlock, !terms.isLocked && { why: "It is unlocked when you save." }),
          },
        ]
      : []),
    {
      text: "Delete",
      onSelect: () => void remove(),
      isDanger: true,
      ...firstOf(edit, unsaved, isClosed && { why: "The plan is closed. Reopen it first." }),
    },
  ];
  const shownTerms: readonly (readonly [string, string])[] = [
    ["Date of Agreement", date(terms.PayPlanDate)],
    ["Total Principal Amount", showMoney(Figures ? cents(Figures.Principal) : principalOf(items))],
    ["Tx Completed Amount", showMoney(completedOf(rows, items, terms.planned))],
    ["Date of First Payment", date(terms.DatePayPlanStart)],
    ["Down Payment", showMoney(terms.downPayment)],
    ["APR", String(terms.APR)],
    ...(terms.APR > 0 && interestStart(terms) ? [["Interest Start Date", date(interestStart(terms))] as const] : []),
    ["Payment Amount", showMoney(terms.payment)],
    ...(terms.NumberOfPayments > 0 ? [["Number of Payments", String(terms.NumberOfPayments)] as const] : []),
    ["Charge Frequency", frequencies.find((one) => one.value === terms.ChargeFrequency)?.text ?? ""],
  ];
  const accountOf = (number: number) =>
    number ? <Link to={`/patients/${number}/account`}>{nameOf(number)}</Link> : nameOf(number);
  const facts: readonly (readonly [string, ReactNode])[] = [
    ["Patient", accountOf(PatNum)],
    ["Guarantor", accountOf(terms.Guarantor)],
    ["Category", terms.PlanCategory ? lists.defName(terms.PlanCategory) : "None"],
    ...(terms.Note ? [["Note", terms.Note] as const] : []),
  ];
  const isOpen = isChanged || !stored;

  const production = (
    <Production
      rows={rows}
      isComing={open.data === undefined && open.error === null}
      items={items}
      planned={terms.planned}
      onPlanned={(planned) => change({ planned })}
      onItems={(next) => {
        setMessage(null);
        setItems(next);
      }}
      onWrong={note}
      onRemove={(row) =>
        isChanged ? setMessage({ texts: ["Save the plan first."], isDoubt: false }) : void takeOff(row)
      }
      blocked={noProduction}
      {...(stored && { onClose: () => setChoosing(false) })}
    />
  );
  const fields = (
    <Card
      title="Terms"
      actions={
        <Templates
          terms={terms}
          lists={lists}
          isStored={stored !== null}
          why={blockedText(noProduction)}
          onChange={(next) => change(next)}
        />
      }
    >
      <TermsFields
        terms={terms}
        principal={principalOf(items)}
        held={{ downPayment: stored !== null, firstPayment: hasCharges, guarantor: hasCharges || isPaid }}
        people={window.Patients.filter(
          (one) => (one.IsInFamily && !one.IsMerged) || one.PatNum === terms.Guarantor,
        ).map((one) => ({
          value: one.PatNum,
          text: nameOf(one.PatNum),
        }))}
        lists={lists}
        unlock={begunTerms.isLocked ? blockedText(noUnlock) : undefined}
        onChange={change}
        onWrong={note}
      />
    </Card>
  );

  return (
    <div className={styles.page}>
      <PageHead
        title="Payment Plan"
        actions={
          <>
            {isOpen ? (
              <Button onPress={() => router.history.push(account)}>Cancel</Button>
            ) : (
              !isClosed && (
                <Button {...noChange} onPress={() => void closePlan()}>
                  Close Plan
                </Button>
              )
            )}
            {isClosed ? (
              <Button kind="primary" busy={busy === "save"} {...noSave} onPress={() => void send({ IsClosed: false })}>
                Reopen
              </Button>
            ) : (
              <Button
                kind="primary"
                busy={busy === "save"}
                {...firstOf(noChange, !isOpen && { why: "Nothing was changed." })}
                onPress={() => void send()}
              >
                Save
              </Button>
            )}
            {stored && (
              <MenuButton entries={more} icon="more" iconOnly>
                More actions
              </MenuButton>
            )}
          </>
        }
      >
        <Link to={account} className={styles.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
        {stored ? (
          <Mark kind={isClosed ? "plain" : "good"}>{isClosed ? "Closed" : "Active"}</Mark>
        ) : (
          <Mark kind="accent">New</Mark>
        )}
        {stored && <Mark kind={window.Signature?.Valid === false ? "attention" : "plain"}>{signature}</Mark>}
        {begunTerms.isLocked && <Mark>Locked</Mark>}
      </PageHead>
      {isNewer && (
        <Bar kind="warning" actions={<Button onPress={onShowNewer}>Show it as it is now</Button>}>
          {ownSave === "lost"
            ? "The plan has changed since you saved it. That was probably your own save, whose answer got lost. Press Save once more to be sure: it is saved only once."
            : ownSave
              ? maybeOwnText("This plan")
              : "Someone else changed this plan meanwhile. What you typed can't be saved any more."}
        </Bar>
      )}
      {!stored && isOff(noSave) && <Bar kind="info">{blockedText(noSave) ?? ""}</Bar>}
      {isLate && (
        <Bar kind="warning">
          What is due by today could not be charged now. It is charged tonight, or when the plan is opened again.
        </Bar>
      )}
      {begun.IsUnfinished && (
        <Bar kind="warning">A save of this plan isn't finished yet. Until then nothing is charged on it.</Bar>
      )}
      {Figures?.IsOvercharged && (
        <Bar kind="warning">
          More was charged than this plan may charge. The report{" "}
          <Link to="/reports/payment-plans-overcharged">Payment Plans Overcharged</Link> shows a breakdown of the
          overcharged production.
        </Bar>
      )}
      {message && (
        <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
          {message.texts.join(" ")}
        </Bar>
      )}
      {stored && Figures && (
        <section aria-label="Figures" className={accountStyles.balances}>
          <dl>
            {(
              [
                ["Balance", currency(cents(Figures.Balance))],
                ["Accumulated Due", showMoney(cents(Figures.AccumulatedDue))],
                ["Paid so far", showMoney(cents(Figures.Paid))],
                ["Principal paid so far", showMoney(cents(Figures.PrincipalPaid))],
                ["Total Cost of Loan", showMoney(cents(Figures.TotalCost))],
              ] as const
            ).map(([name, text], at) => (
              <div key={name} className={at === 0 ? accountStyles.main : undefined}>
                <dt>{name}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {stored && Standing && (
        <PlanStanding
          standing={Standing}
          PatNum={stored.Guarantor ?? PatNum}
          lists={lists}
          blocked={firstOf(unsaved)}
          onMoved={saves.reread}
        />
      )}
      <div className={styles.columns}>
        <div className={own.steps}>
          {isChoosing && production}
          {isTyping && fields}
          {stored && (
            <Schedule
              window={window}
              lists={lists}
              today={today}
              onDelete={!isClosed ? (row) => void removeCharge(row) : undefined}
              deleting={firstOf(edit, unsaved)}
              onEdit={(PayPlanChargeNum) => charges.edit({ PayPlanNum, PayPlanChargeNum })}
              editing={firstOf(edit, unsaved)}
            />
          )}
        </div>
        <div className={styles.side}>
          {isChanged && (
            <Card title={stored ? "After Save" : "Charges Due"}>
              <p className={styles.quiet}>
                {stored
                  ? "The charges to come are those of the plan as it is saved. With the new terms they show after Save."
                  : "The charges show after Save: each payment with its day, its interest and what is left."}
              </p>
            </Card>
          )}
          {!stored && !isChanged && (
            <Card title="Charges Due">
              <p className={styles.quiet}>Choose what the plan is for, then its terms. The charges show after Save.</p>
            </Card>
          )}
          {stored && !isTyping && (
            <Card
              title="Terms"
              actions={
                <Button icon="edit" {...noChange} onPress={() => setTyping(true)}>
                  Edit
                </Button>
              }
            >
              <Names all={shownTerms} />
            </Card>
          )}
          {stored && !isChoosing && (
            <Card
              title="Production"
              actions={
                <Button icon="add" {...noProduction} onPress={() => setChoosing(true)}>
                  Add
                </Button>
              }
            >
              {onPlan.length === 0 && <p className={styles.quiet}>None. The plan is for an amount alone.</p>}
              {onPlan.map((row) => {
                const only = items.find((one) => itemKey(one) === row.key)?.only ?? null;
                return (
                  <div key={row.key} className={own.item}>
                    <div>
                      <p>{row.text}</p>
                      <p className={styles.quiet}>
                        {[row.date, row.provider, row.status === "Treatment Planned" && row.status]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <strong>{showMoney(only ?? row.item.amount)}</strong>
                  </div>
                );
              })}
            </Card>
          )}
          {stored && (
            <Card title="About this plan">
              <Names all={facts} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

const Names = ({ all }: { all: readonly (readonly [string, ReactNode])[] }) => (
  <dl className={styles.figures}>
    {all.map(([name, text]) => (
      <div key={name} className={own.pair}>
        <dt>{name}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>
);
