// SPDX-License-Identifier: AGPL-3.0-or-later
// Ortho Case: one fee for a whole treatment, who pays it, and how it is spread over banding, visits and debond (docs/pages/ortho-case.md).
import { useLocation, useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { ApiError } from "../../../api/client";
import { useAddress } from "../../../app/address";
import type { PageProps } from "../../../app/built";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { Link } from "../../../app/Link";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { Icon } from "../../../ui/Icon";
import { useKeys } from "../../../ui/keys";
import { Mark, Meter } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { MoneyField } from "../../../ui/MoneyField";
import { type Cents, showMoney } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading, Locked } from "../../../ui/States";
import page from "../claims/Claim.module.css";
import { type Lists, useAccountLists } from "../lists";
import {
  amountOf,
  amountsOff,
  type CaseFields,
  caseBody,
  caseFault,
  caseFields,
  fromHere,
  hasBegun,
  isDebonded,
  newCase,
  newPlanFor,
  percentOf,
  portionsOf,
  portionsOff,
  proceduresOf,
  type Step,
  stepDate,
  stepsOf,
  treatmentDays,
  type Window,
  withCount,
  withFee,
  withoutProcedures,
  withPart,
  withPortion,
  withTransfer,
  withVisit,
} from "../ortho-cases/case";
import styles from "../ortho-cases/cases.module.css";
import { useCaseSaves } from "../ortho-cases/saves";
import { List } from "../Part";
import { amount, date } from "../words";

export default function OrthoCase({ number: PatNum = 0 }: PageProps) {
  const { missing, isKnown } = useRights();
  const blocked = missing("AccountModule");
  const isBlocked = Boolean(blocked.needs || blocked.why);
  const isOn = isKnown && !isBlocked && PatNum > 0;
  const given = useLocation({ select: ({ search }) => Number((search as { case?: unknown }).case) || 0 });
  const lists = useAccountLists();
  const stored = useApi("getOrthoCaseEdit", { Path: { OrthoCaseNum: given } }, { isOn: isOn && given > 0 });
  // Whether there is a second insurance, and which payment plans the patient has.
  const inputs = { Path: { PatNum }, Query: { IsFamily: false, Entries: false, Parts: ["Insurance" as const] } };
  const account = useApi("getAccountModule", inputs, { isOn });
  const head = (children: ReactNode, actions?: ReactNode, mark?: ReactNode) => (
    <div className={page.page}>
      <PageHead title="Ortho Case" actions={actions}>
        <Link to={`/patients/${PatNum}/account`} className={page.back}>
          <Icon name="left" />
          <span className="only-read">Back to the account</span>
        </Link>
        {mark}
      </PageHead>
      {children}
    </div>
  );
  if (isBlocked) return head(<Locked {...blocked} />);
  const isReady = lists.lists && account.data && (given === 0 || stored.data);
  const error = isReady ? null : (stored.error ?? account.error ?? lists.error);
  if (error) {
    const { title, text, request } = troubleOf(error);
    const again = () => {
      lists.refetch();
      for (const one of [stored, account]) if (one.error) void one.refetch();
    };
    return head(
      <Failed title={title} request={request} onRetry={again}>
        <p>{text}</p>
      </Failed>,
    );
  }
  const window = given > 0 ? stored.data?.data : undefined;
  if (!lists.lists || !account.data || (given > 0 && !window)) return head(<Loading />);
  const insurance = account.data.data.Insurance?.find((one) => one.PatNum === PatNum)?.Items ?? [];
  return (
    <Shown
      key={given}
      {...{ PatNum, window, head }}
      lists={lists.lists}
      hasSecond={window?.HasSecondaryInsurance ?? insurance.length > 1}
      plans={(account.data.data.PayPlans ?? [])
        .filter((one) => one.Type === "Dynamic" && !one.IsClosed && one.PayPlanNum)
        .map((one) => ({ value: one.PayPlanNum ?? 0, text: `${date(one.Date)}, ${amount(one.TotalCost)}` }))}
      readAgain={async () => {
        const { data, error: fault } = await stored.refetch();
        if (fault instanceof ApiError && fault.status === 404) return null;
        return data && { fields: caseFields(data.data), etag: data.data.RowETag };
      }}
    />
  );
}

function Shown({
  PatNum,
  window,
  lists,
  hasSecond,
  plans,
  readAgain,
  head,
}: {
  PatNum: number;
  window: Window | undefined;
  lists: Lists;
  hasSecond: boolean;
  plans: readonly { value: number; text: string }[];
  readAgain: Parameters<typeof useForm<CaseFields>>[0]["readAgain"];
  head: (children: ReactNode, actions?: ReactNode, mark?: ReactNode) => ReactNode;
}) {
  const ask = useAsk();
  const tell = useTell();
  const router = useRouter();
  const { missing } = useRights();
  const saves = useCaseSaves();
  const [isClosing, setClosing] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const number = window?.OrthoCase.OrthoCaseNum;
  // What was entered for a second insurance shows also when there is none any more.
  const hasSecondary = hasSecond || (window?.OrthoCase.FeeInsSecondary ?? 0) > 0;
  const [first] = useState(() => newCase(hasSecondary));
  const stored = useMemo(() => (window ? caseFields(window) : first), [window, first]);
  const [{ plan: made }, setAddress] = useAddress();
  const form = useForm<CaseFields>({
    stored: { fields: stored, etag: window?.RowETag },
    isNew: !window,
    check: () => ({}),
    send: (mine, _, etag) => saves.save(caseBody(PatNum, window, mine), etag),
    readAgain,
  });
  const { mine, set } = form;
  // One comes back from the plan that was made for this case: it is chosen, and goes to the case with Save.
  const takesPlan = Number(made) > 0 && plans.some(({ value }) => value === Number(made)) && !window?.PayPlanNum;
  useEffect(() => {
    if (!takesPlan) return;
    set({ PayPlanNum: Number(made) });
    setAddress({ plan: undefined }, { replace: true });
  }, [takesPlan, made, set, setAddress]);
  const procedures = proceduresOf(window ?? { Procedures: [] }, mine.detached);
  const isActive = window?.OrthoCase.IsActive !== false;
  const isOver = isDebonded(procedures);
  const isFixed = !isActive || hasBegun(procedures);
  // Nothing is entered before it is known where the treatment begins.
  const waits = !mine.isTransfer && mine.BandingProcNum === null;
  const isShown = isFixed || waits;
  /** By the field, its label: what is typed there is no amount, percent or day. It stays, and nothing is saved until it is right. */
  const [wrong, setWrong] = useState<Readonly<Partial<Record<keyof CaseFields, string>>>>({});
  const note = (field: keyof CaseFields, label: string | null) =>
    setWrong(({ [field]: _, ...others }) => (label === null ? others : { ...others, [field]: label }));
  const change = (next: CaseFields) => {
    // Another amount takes the place of what is typed.
    for (const field of Object.keys(wrong) as (keyof CaseFields)[]) if (next[field] !== mine[field]) note(field, null);
    set(next);
  };
  const mistyped = () => {
    const [label] = Object.values(wrong);
    return label && `What is typed in '${label}' is not valid. Please correct it first.`;
  };

  const codes = lists
    .text("OrthoBandingCodes")
    .split(",")
    .map((one) => one.trim());
  const planned = useApi(
    "listProcedures",
    { Query: { PatNum, ProcStatus: "TP", Limit: 1000 } },
    { isOn: !isFixed && !mine.isTransfer },
  );
  const bandings = (planned.data?.data.Items ?? []).filter((one) =>
    codes.includes(lists.code(one.CodeNum)?.ProcCode ?? ""),
  );
  const own = procedures.banding;
  const choices = [...(own && !bandings.some((one) => one.ProcNum === own.ProcNum) ? [own] : []), ...bandings].map(
    ({ ProcNum = 0, CodeNum }) => {
      const code = lists.code(CodeNum);
      return { value: ProcNum, text: [code?.ProcCode, code?.AbbrDesc || code?.Descript].filter(Boolean).join(" - ") };
    },
  );
  const chooseBanding = (ProcNum: number | null) => {
    const chosen = bandings.find((one) => one.ProcNum === ProcNum);
    if (chosen?.Discount) return form.say("Banding Procedures with discounts cannot be attached to an ortho case.");
    set({ BandingProcNum: ProcNum });
  };

  // One goes once the form knows that nothing of it waits any more, or it would ask about what is saved.
  const [isEnded, setEnded] = useState(false);
  useEffect(() => {
    if (isEnded) router.history.push(`/patients/${PatNum}/account`);
  }, [isEnded, router, PatNum]);
  const save = async () => {
    const fault = mistyped() || (isActive ? caseFault(mine) : undefined);
    if (fault) return form.say(fault);
    if (await form.save()) {
      tell({ kind: "done", text: "The ortho case was saved." });
      // A new one has its number in the account.
      if (!window) setEnded(true);
    }
  };
  useKeys([{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);
  const shut = async () => {
    const fault = mistyped() || caseFault(mine);
    if (fault) return form.say(fault);
    const isSure = await ask({
      title: "Close this case?",
      text: "It is not active any more, and no procedure is added to it. Make Active in the account opens it again.",
      yes: "Close Case",
    });
    if (!isSure) return;
    setClosing(true);
    const isClosed = await form.sendWith((_, etag) =>
      saves.save(caseBody(PatNum, window, mine, { isClosed: true }), etag),
    );
    setClosing(false);
    if (isClosed) tell({ kind: "done", text: "The case is closed." });
  };
  const remove = async (text: string) => {
    if (!number) return;
    if (!(await ask({ title: "Delete this ortho case?", text, yes: "Delete", isDanger: true }))) return;
    if (await form.sendWith((_, etag) => saves.remove(number, etag ?? ""), { isAnyway: true })) {
      tell({ kind: "done", text: "The ortho case was deleted." });
      setEnded(true);
    }
  };

  const steps = stepsOf(mine, procedures);
  const chosen = steps.find((one) => selected.has(one.key));
  const detach = async () => {
    if (!chosen) return;
    const numbers = fromHere(steps, chosen.key);
    if (chosen.key === "banding")
      return remove("Detaching the banding procedure requires that the ortho case be deleted. Its procedures stay.");
    const isSure = await ask({
      title: "Detach procedures?",
      text: `${numbers.length === 1 ? "This procedure comes" : `These ${numbers.length} procedures come`} off the case: the selected one with all after it. It counts once you save.`,
      yes: "Detach",
    });
    if (!isSure) return;
    setSelected(new Set());
    set(withoutProcedures(mine, numbers, window));
  };
  const noDetach: Blocked = !isActive
    ? { why: "The case is not active." }
    : !chosen || fromHere(steps, chosen.key).length === 0
      ? { why: "Select a completed procedure first." }
      : {};
  const columns: readonly Column<Step>[] = [
    { id: "name", head: "Procedure", width: 120, grow: 1, text: ({ name }) => name },
    { id: "percent", head: "Percent", width: 80, align: "right", text: (one) => percentOf(one.amount, mine.fee) },
    { id: "amount", head: "Amount", width: 90, align: "right", text: (one) => showMoney(one.amount) },
    { id: "day", head: "Date Completed", width: 130, grow: 1, text: stepDate },
  ];
  type Part = "fee" | "patient" | "primary" | "secondary" | "banding" | "visits" | "debond" | "visit";
  const money = (label: string, field: Part, take: (next: Cents | null) => void) => (
    <MoneyField
      label={label}
      value={mine[field]}
      readOnly={isShown}
      onChange={(next, fault) => {
        note(field, fault && label);
        if (fault === null) take(next);
      }}
    />
  );
  const row = (label: string, field: Part, take: (next: Cents | null) => void) => (
    <div className={styles.row}>
      {money(label, field, take)}
      <Percent
        label={label}
        value={mine[field]}
        fee={mine.fee}
        readOnly={isShown}
        onWrong={(isWrong) => note(field, isWrong ? `${label} (%)` : null)}
        onChange={take}
      />
      <span aria-hidden="true">%</span>
    </div>
  );
  const doneCount = steps.filter(({ done }) => done).length;
  const days = treatmentDays(mine);
  const planEdit = missing("PayPlanEdit");
  const isDateFixed = !isActive || isOver;
  return head(
    <>
      {form.trouble && (
        <Bar kind="danger" onClose={() => form.say("")}>
          {form.trouble}
        </Bar>
      )}
      {waits && isActive && !isFixed && (
        <Bar kind="info">
          Choose the banding procedure first, or check that it is a transfer from another orthodontist.
        </Bar>
      )}
      {!isActive && <Bar kind="info">This case is not active, so it is only shown. Make Active is in the account.</Bar>}
      <div className={page.wide}>
        <div className={styles.stack}>
          <Card title="Fee Details">
            <div className={styles.stack}>
              {!isFixed && (
                <div className={page.facts}>
                  {money("Fee", "fee", (fee) => change(withFee(mine, fee, hasSecondary)))}
                  {money("Patient Portion", "patient", (next) =>
                    change(withPortion(mine, "patient", next, hasSecondary)),
                  )}
                  {money("Primary Insurance", "primary", (next) =>
                    change(withPortion(mine, "primary", next, hasSecondary)),
                  )}
                  {hasSecondary &&
                    money("Secondary Insurance", "secondary", (next) =>
                      change(withPortion(mine, "secondary", next, hasSecondary)),
                    )}
                </div>
              )}
              {!isFixed && <Off by={portionsOff(mine)} what="The portions" />}
              {window && (
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">
                        <span className="only-read">Portion</span>
                      </th>
                      <th scope="col">Total</th>
                      <th scope="col">Completed</th>
                      <th scope="col">Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {portionsOf(mine, procedures, hasSecondary).map(({ name, total, done, left }) => (
                      <tr key={name}>
                        <th scope="row">{name}</th>
                        <td>{total === null ? "" : showMoney(total)}</td>
                        <td>{showMoney(done)}</td>
                        <td>{showMoney(left)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
          <Card
            title="Procedures"
            isFlush
            actions={
              window && (
                <>
                  <span className={styles.quiet}>{`${doneCount} of ${steps.length} done`}</span>
                  <Button {...noDetach} onPress={() => void detach()}>
                    Detach Selected
                  </Button>
                </>
              )
            }
          >
            <List isTall>
              <Grid
                label="Procedures of the case"
                rows={steps}
                columns={columns}
                rowKey={({ key }) => key}
                keepsOrder
                selected={selected}
                onSelect={(next) => setSelected(next)}
                empty="They show once fee, amounts and visits are entered."
              />
            </List>
          </Card>
        </div>
        <div className={styles.stack}>
          <Card title="Dates">
            <div className={styles.stack}>
              <CheckField
                label="Is Transfer from another orthodontist"
                checked={mine.isTransfer}
                readOnly={isFixed}
                onChange={(isTransfer) => change(withTransfer(mine, isTransfer))}
              />
              {!mine.isTransfer && (
                <PickField
                  label="Banding Procedure"
                  value={mine.BandingProcNum}
                  readOnly={isFixed}
                  choices={choices}
                  onChange={chooseBanding}
                  hint={
                    !isFixed && planned.data && choices.length === 0 ? "No banding procedure is planned." : undefined
                  }
                />
              )}
              <DateField
                label={mine.isTransfer ? "Transfer Date" : "Banding Date"}
                value={mine.BandingDate}
                readOnly={isFixed}
                onChange={(BandingDate, fault) => {
                  note("BandingDate", fault && (mine.isTransfer ? "Transfer Date" : "Banding Date"));
                  if (fault === null) set({ BandingDate });
                }}
              />
              <DateField
                label={isOver ? "Debond Date" : "Expected Debond Date"}
                value={mine.DebondDate}
                readOnly={isDateFixed}
                onChange={(DebondDate, fault) => {
                  note("DebondDate", fault && (isOver ? "Debond Date" : "Expected Debond Date"));
                  if (fault === null) set({ DebondDate });
                }}
              />
              {days !== null && (
                <p
                  className={styles.quiet}
                >{`${isOver ? "Days of treatment" : "Expected days of treatment"}: ${days}`}</p>
              )}
            </div>
          </Card>
          <Card title="Procedure Breakdown">
            <div className={styles.stack}>
              {!mine.isTransfer && row("Banding Amount", "banding", (next) => change(withPart(mine, "banding", next)))}
              {row("All Visits Amount", "visits", (next) => change(withPart(mine, "visits", next)))}
              {row("Debond Amount", "debond", (next) => change(withPart(mine, "debond", next)))}
              {!isFixed && <Off by={amountsOff(mine)} what="The amounts" />}
            </div>
          </Card>
          <Card title="Visit Details">
            <div className={styles.stack}>
              {window && (
                <Meter
                  label="Visits Completed"
                  text={`${procedures.visits.length} of ${mine.count ?? 0}`}
                  value={procedures.visits.length}
                  max={mine.count ?? 0}
                />
              )}
              <TextField
                label="Visits Planned"
                value={mine.count === null ? "" : String(mine.count)}
                inputMode="numeric"
                align="right"
                readOnly={isShown}
                onChange={(text) => {
                  const digits = text.replace(/\D/g, "").slice(0, 3);
                  change(withCount(mine, digits === "" ? null : Number(digits)));
                }}
              />
              {row("Amount per Visit", "visit", (next) => change(withVisit(mine, next)))}
            </div>
          </Card>
          <Card title="Payment Plan">
            {window?.PayPlanNum ? (
              <Link
                to={`/payment-plans/${window.PayPlanNum}`}
              >{`Payment plan of ${date(window.PayPlan?.PayPlanDate)}`}</Link>
            ) : (
              <div className={styles.stack}>
                <PickField
                  label="Plan that pays this case"
                  none="None"
                  canBeNone
                  value={mine.PayPlanNum}
                  choices={plans}
                  readOnly={Boolean(planEdit.needs || planEdit.why)}
                  onChange={(PayPlanNum) => set({ PayPlanNum })}
                />
                {window && number ? (
                  <Link to={newPlanFor(PatNum, number, procedures)}>New payment plan</Link>
                ) : (
                  <p className={styles.quiet}>A new plan can be made once the case is saved.</p>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>,
    <>
      {window && isActive && hasBegun(procedures) && (
        <Button busy={isClosing} onPress={() => void shut()}>
          Close Case
        </Button>
      )}
      <Button kind="primary" busy={form.isSaving && !isClosing} onPress={() => void save()}>
        Save
      </Button>
      {window && (
        <MenuButton
          icon="more"
          iconOnly
          entries={[
            {
              text: "Delete",
              isDanger: true,
              onSelect: () => void remove("The procedures and the payment plan stay, and so do their estimates."),
              ...(!isActive && { why: "Only an active case can be deleted." }),
            },
          ]}
        >
          More actions
        </MenuButton>
      )}
    </>,
    window ? (
      <Mark kind={isActive ? "good" : "plain"}>{isActive ? "Is Active" : "Not active"}</Mark>
    ) : (
      <Mark kind="accent">New</Mark>
    ),
  );
}

/** While one types: what the parts are too much or too little. Save says it too. */
const Off = ({ by, what }: { by: Cents | null; what: string }) => (
  <p role="status" className={by === null ? "only-read" : styles.off}>
    {by === null ? "" : `${what} are ${showMoney(Math.abs(by))} ${by > 0 ? "more" : "less"} than the fee.`}
  </p>
);

/** An amount as a part of the fee. What is no percent stays there, and says so. */
function Percent({
  label,
  value,
  fee,
  readOnly,
  onWrong,
  onChange,
}: {
  label: string;
  value: Cents | null;
  fee: Cents | null;
  readOnly: boolean;
  onWrong: (isWrong: boolean) => void;
  onChange: (value: Cents) => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  const [isLeft, setLeft] = useState(false);
  // Another amount from outside takes the place of the text.
  const [given, setGiven] = useState(value);
  if (value !== given) {
    setGiven(value);
    if (typed !== null && amountOf(typed, fee) !== value) setTyped(null);
  }
  const next = typed === null || typed.trim() === "" ? undefined : amountOf(typed, fee);
  const isWrong = typed !== null && typed.trim() !== "" && next === undefined;
  return (
    <TextField
      label={`${label}, percent`}
      labelHidden
      align="right"
      inputMode="decimal"
      value={typed ?? percentOf(value, fee)}
      readOnly={readOnly}
      fault={isLeft && isWrong ? "0 to 100" : undefined}
      onChange={(text) => {
        setTyped(text);
        setLeft(false);
        // With each letter, so that a save by key has what is on the screen.
        const amount = amountOf(text, fee);
        onWrong(text.trim() !== "" && amount === undefined);
        if (amount !== undefined && amount !== value) onChange(amount);
      }}
      onBlur={() => {
        setLeft(true);
        if (!isWrong) setTyped(null);
      }}
    />
  );
}
