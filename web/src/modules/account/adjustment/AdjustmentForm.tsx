// SPDX-License-Identifier: AGPL-3.0-or-later
// The fields of an adjustment, new or stored, and what is left on its procedure with it.
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../../api/client";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, prefOf } from "../../../app/lists";
import { isMaybeOwn, maybeOwnText } from "../../../app/ownSave";
import { useUnsaved } from "../../../app/panel";
import { nameOf, usePatients } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, type Saved, useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { isSameVersion } from "../../../app/version";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button, blockedText } from "../../../ui/Button";
import { Card, Facts } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField, RadioField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { dollars, showMoney, toCents, toDollars } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { procedureName } from "../entry-words";
import type { Lists } from "../lists";
import styles from "./adjustment.module.css";
import {
  amountOf,
  bodyOf,
  changesOf,
  type Draft,
  defaultPercent,
  draftOf,
  excludedTypes,
  faultsOf,
  type Given,
  holdOf,
  isAmong,
  isDenied,
  isOfDiscountPlan,
  newDraft,
  percentOf,
  type Rows,
  readPercent,
  signed,
  title,
  typesOf,
  type Window,
  worksIn,
} from "./rules";
import { type Charge, SelectProcedure } from "./SelectProcedure";

/** The figures of a procedure that was attached here. Those of the one that it came with are in the window's own answer. */
function useProcedure(window: Window, ProcNum: number | null) {
  const { PatNum, Adjustment: stored } = window;
  const isOther = ProcNum !== null && window.Procedure?.ProcNum !== ProcNum;
  const Query = { ProcNum: ProcNum ?? 0 };
  const ofStored = useApi(
    "getAdjustmentEdit",
    { Path: { AdjNum: stored?.AdjNum ?? 0 }, Query },
    { isOn: isOther && stored !== null },
  );
  const ofNew = useApi("getNewAdjustmentEdit", { Query: { PatNum, ...Query } }, { isOn: isOther && stored === null });
  const answer = stored ? ofStored : ofNew;
  if (ProcNum === null) return { procedure: null, error: null, again: () => {} };
  const procedure = isOther ? (answer.data?.data.Procedure ?? null) : window.Procedure;
  return { procedure, error: isOther ? answer.error : null, again: () => void answer.refetch() };
}

const isSame = (one: Draft, other: Draft) =>
  (Object.keys(one) as (keyof Draft)[]).every((name) => one[name] === other[name]);

const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text]
    .filter(Boolean)
    .join(". ")
    .replace(/([.?!])\. /g, "$1 ");
};

export function AdjustmentForm({
  window,
  given,
  lists,
  rows,
  onAnew,
  onClose,
}: {
  window: Window;
  /** Of a new one. */
  given?: Given;
  lists: Lists;
  rows: Rows;
  /** Begins again with what is stored now. */
  onAnew?: () => Promise<void>;
  onClose: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const rights = useRights();
  const saveAsking = useSaveAsking();
  const { save: create } = useSave("createAdjustment", { record: "the adjustment" });
  const { save: update } = useSave("updateAdjustment");
  const { save: remove } = useSave("deleteAdjustment");
  const me = useApi("getAuthMe", {}).data?.data.User;

  // ---- Which types -----------------------------------------------------------------------------------------------------------------------

  const { PatNum } = window;
  /** As it was read for this form. What comes later shows in the figures, and who saves over it is told. */
  const [stored] = useState(window.Adjustment);
  const [etag] = useState(window.RowETag);
  const isNew = stored === null;
  const defs = defsOf(rows.Defs, "AdjTypes", { withHidden: true });
  const typeOf = (number: number | null | undefined) => defs.find((one) => one.DefNum === number);
  const denied = (type: number) => isDenied(type, me?.UserGroupNums ?? [], rows.GroupPermissions);
  const guarantor = window.Patients.find((one) => one.PatNum === one.Guarantor) ?? window.Patients[0];
  const excluded = excludedTypes(rows, guarantor?.ClinicNum ?? null);
  const asksExcluded = window.IsGuarantorInCollections && excluded.size > 0;
  const [onlyExcluded, setOnlyExcluded] = useState(asksExcluded);
  const typesWith = (only: boolean) =>
    typesOf(defs, { isDenied: denied, excluded, onlyExcluded: only, stored: stored?.AdjType ?? null });
  const types = typesWith(onlyExcluded);

  // ---- What is entered -------------------------------------------------------------------------------------------------------------------

  /** A new one on a procedure takes the percent that the practice has given to its type. */
  const withPercent = (draft: Draft): Draft => {
    const percent = isNew && draft.ProcNum !== null ? defaultPercent(typeOf(draft.type)) : null;
    return percent === null ? draft : { ...draft, isPercent: true, percent, amount: null };
  };
  const [base] = useState<Draft>(() => {
    if (stored) return draftOf(stored, defs);
    const draft = newDraft({ PatNum, ...given }, window, today);
    return withPercent({ ...draft, type: isAmong(types, draft.type) ? draft.type : null });
  });
  const [draft, setDraft] = useState(base);
  const change = (next: Partial<Draft>) => setDraft((before) => ({ ...before, ...next }));
  const [typedWrong, setTypedWrong] = useState({ day: false, procDay: false, amount: false });
  const [isChoosing, setChoosing] = useState(false);
  const [editsAnyway, setEditsAnyway] = useState(false);
  const { procedure, error: figuresError, again } = useProcedure(window, draft.ProcNum);

  const type = typeOf(draft.type);
  const fee = procedure && toCents(procedure.Fee);
  const amount = amountOf(draft, fee);

  // ---- What one may do -------------------------------------------------------------------------------------------------------------------

  const ownType = typeOf(stored?.AdjType);
  const typeDenied: Blocked =
    ownType && denied(ownType.DefNum)
      ? {
          why: `A user with the Security Admin permission must grant you access for adjustment type: ${ownType.ItemName}`,
        }
      : {};
  const blocked: Blocked = isNew
    ? {}
    : typeDenied.why
      ? typeDenied
      : rights.missing("AdjustmentEdit", { day: stored.AdjDate ?? undefined });
  const why = blockedText(blocked);
  const hold = holdOf(window);
  const isZeroOfToday =
    stored?.AdjAmt === 0 && stored.DateEntry?.slice(0, 10) === today && rights.may("AdjustmentEditZero");
  const notDeleted: Blocked =
    hold === "payment"
      ? { why: "Cannot delete adjustment while a payment split is attached." }
      : hold === "plan"
        ? { why: "Cannot delete adjustment that is attached to a payment plan." }
        : why && (typeDenied.why || !isZeroOfToday)
          ? blocked
          : {};

  const [busy, setBusy] = useState<"saving" | "deleting" | null>(null);
  const readOnly = why !== undefined || busy !== null;
  const isKept = draft.ProcNum !== null && prefOf(rows.Prefs, "RigorousAdjustments") === "0" && !editsAnyway;

  // ---- Save and Delete ------------------------------------------------------------------------------------------------------------------

  const asksSource = Boolean(given?.asksSource) && window.IsGuarantorInCollections;
  const faults = faultsOf(draft, { fee, today, prefs: rows.Prefs, isNew, asksSource, ...rights });
  const hasFaults = Object.keys(faults).length > 0 || Object.values(typedWrong).some(Boolean);
  const [wasTried, setTried] = useState(false);
  const shown = wasTried ? faults : {};
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [wasChanged, setWasChanged] = useState<"theirs" | "maybeOwn" | null>(null);

  const isChanged = !isSame(draft, base) || Object.values(typedWrong).some(Boolean);
  useUnsaved(isChanged);
  const isDone = useRef(false);
  /** With Ctrl+Enter the panel closes too, after Save has. The second time would close the one that comes back. */
  const closeOnce = () => {
    if (isDone.current) return;
    isDone.current = true;
    onClose();
  };
  const finish = (saved: Saved<"createAdjustment" | "updateAdjustment" | "deleteAdjustment">): boolean => {
    setBusy(null);
    if (saved.ok) {
      closeOnce();
      return true;
    }
    const { error } = saved;
    if (isCancelled(error)) return false;
    if (error instanceof ApiError && error.status === 412) setWasChanged(isMaybeOwn(error) ? "maybeOwn" : "theirs");
    else setMessage({ text: wordsOf(error), isDoubt: isInDoubt(error) });
    return false;
  };

  const save = async () => {
    setTried(true);
    setMessage(null);
    if (busy || why !== undefined || hasFaults || isChoosing) return false;
    if (!stored) {
      const Body = bodyOf(PatNum, draft, fee, type);
      setBusy("saving");
      const { saved } = await saveAsking<"createAdjustment">((Answers) => create({ Body: { ...Body, Answers } }));
      return finish(saved);
    }
    const changes = changesOf(base, draft, fee, { before: ownType, now: type });
    // Nothing was changed, so nothing goes out and the security log gets no line.
    if (!changes) {
      closeOnce();
      return true;
    }
    const Path = { AdjNum: stored.AdjNum ?? 0 };
    setBusy("saving");
    const { saved } = await saveAsking<"updateAdjustment">((Answers) =>
      update({ Path, Body: { ...changes, Answers } }, { etag }),
    );
    return finish(saved);
  };

  const deleteIt = async () => {
    if (busy || !stored) return;
    const text = `${ownType?.ItemName ?? "Adjustment"}, ${dollars(stored.AdjAmt ?? 0)}. It can't be undone.`;
    if (!(await ask({ title: "Delete this adjustment?", text, yes: "Delete", isDanger: true }))) return;
    setMessage(null);
    setBusy("deleting");
    const Path = { AdjNum: stored.AdjNum ?? 0 };
    finish(await remove({ Path }, { etag, deletes: [{ name: "getAdjustmentEdit", inputs: { Path } }] }));
  };

  // Somebody else has changed it. Who has typed nothing yet simply gets that.
  const isOld = Boolean(window.RowETag) && !isSameVersion(window.RowETag, etag);
  const anew = useRef(onAnew);
  anew.current = onAnew;
  const isUntouched = !isChanged && busy === null;
  useEffect(() => {
    if (isOld && isUntouched && !isDone.current) void anew.current?.();
  }, [isOld, isUntouched]);

  // ---- The procedure --------------------------------------------------------------------------------------------------------------------

  const attach = (charge: Charge) => {
    setChoosing(false);
    const ProcNum = charge.ProcNum ?? null;
    // Linked ones go by their procedure; only with "Manual" each keeps what it has.
    const isLinked = prefOf(rows.Prefs, "RigorousAdjustments") !== "2";
    const next = {
      ...draft,
      ProcNum,
      ...(isLinked && { ProvNum: charge.ProvNum || null, ClinicNum: charge.ClinicNum || null }),
    };
    setDraft(amount ? next : withPercent(next));
  };
  const detach = () => {
    setEditsAnyway(false);
    // A percent needs the fee: what it came to stays.
    change({
      ProcNum: null,
      procDay: procedure?.ProcDate ?? draft.procDay,
      ...(draft.isPercent && { isPercent: false, amount }),
    });
  };

  // ---- What one sees --------------------------------------------------------------------------------------------------------------------

  const { rows: people } = usePatients([PatNum]);
  const patient = people?.[0];
  const form = useRef<HTMLDivElement>(null);
  // One begins with the type, or where it is known with the amount.
  const beginsWith = useRef(base.type === null ? "input[type=radio]" : "[data-amount] input");
  useEffect(() => {
    form.current?.querySelector<HTMLInputElement>(beginsWith.current)?.focus();
  }, []);

  const hasClinics = lists.hasClinics;
  const providers = lists
    .all("Providers")
    .filter((one) => one.ProvNum === draft.ProvNum || (!one.IsHidden && worksIn(draft.ClinicNum, one.ProvNum, rows)))
    .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
    .map((one) => ({
      value: one.ProvNum,
      short: one.Abbr,
      text: [one.LName, one.FName].filter(Boolean).join(", ") || one.Abbr,
    }));
  const clinicList = useClinics(rows);
  const clinics = (clinicList?.rows(draft.ClinicNum) ?? [])
    .filter((one) => one.ClinicNum === draft.ClinicNum || !one.IsHidden)
    .map((one) => ({ value: one.ClinicNum, text: one.Abbr }));
  const choose = (DefNum: number) => setDraft((before) => withPercent({ ...before, type: DefNum }));
  const radios = (all: typeof types.add) =>
    all.map((one) => ({ value: one.DefNum, text: one.IsHidden ? `${one.ItemName} (hidden)` : one.ItemName }));
  const hundredths = draft.isPercent ? readPercent(draft.percent) : null;

  const messages = [
    why && (
      <Bar key="why" kind="info">
        {`To read only. ${why}`}
      </Bar>
    ),
    // After a lost answer the newer one is probably one's own, and the message below says what to do.
    (wasChanged || (isOld && isChanged && busy === null && !message?.isDoubt)) && (
      <Bar
        key="changed"
        kind="warning"
        actions={onAnew && <Button onPress={() => void onAnew()}>Show the change</Button>}
      >
        {wasChanged === "maybeOwn"
          ? maybeOwnText("This adjustment")
          : "Someone else changed this adjustment meanwhile. What you typed is not saved; to go on, look at the change and enter yours again."}
      </Bar>
    ),
    message && (
      <Bar key="message" kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
        {message.text}
      </Bar>
    ),
  ].filter(Boolean);

  return (
    <Panel
      title={title}
      about={patient && nameOf(patient)}
      onClose={() => !isDone.current && onClose()}
      isUnsaved={isChanged}
      isSaving={busy === "saving"}
      {...(!why && { onSave: save })}
      message={messages.length > 0 ? <div className={styles.messages}>{messages}</div> : undefined}
      buttons={
        !isNew && (
          <Button kind="danger" {...notDeleted} busy={busy === "deleting"} onPress={() => void deleteIt()}>
            Delete
          </Button>
        )
      }
    >
      <div ref={form} className={styles.form}>
        {asksSource && (
          <div>
            <RadioField
              label="The guarantor of this family has been sent to TSI for a past due balance. Who made this adjustment?"
              value={draft.source}
              choices={[
                { value: "Office" as const, text: "It is applied by the office" },
                { value: "Agency" as const, text: "It is the result of a payment received from TSI" },
              ]}
              onChange={(source) => change({ source })}
            />
            <Fault text={shown.source} />
          </div>
        )}
        {asksExcluded && !readOnly && !isOfDiscountPlan(ownType) && (
          <CheckField
            label="Only TSI excluded adjustment types"
            checked={onlyExcluded}
            onChange={(only) => {
              setOnlyExcluded(only);
              if (!isAmong(typesWith(only), draft.type)) change({ type: null });
            }}
          />
        )}
        {readOnly || isOfDiscountPlan(ownType) ? (
          <Facts
            facts={[
              {
                name: isOfDiscountPlan(type) ? "Discount Plan" : signed(1, type) < 0 ? "Subtraction" : "Addition",
                value: type?.ItemName ?? "",
              },
            ]}
          />
        ) : (
          <div>
            <div className={styles.types}>
              <RadioField label="Additions" value={draft.type} choices={radios(types.add)} onChange={choose} />
              <RadioField label="Subtractions" value={draft.type} choices={radios(types.subtract)} onChange={choose} />
            </div>
            <Fault text={shown.type} />
          </div>
        )}
        <Fields>
          <div data-amount="">
            {draft.isPercent ? (
              <TextField
                label="Percent"
                required
                letters={8}
                align="right"
                inputMode="decimal"
                value={draft.percent}
                readOnly={readOnly}
                fault={shown.amount}
                hint={
                  hundredths !== null && fee !== null
                    ? `Amount: ${dollars(toDollars(percentOf(fee, hundredths)))}`
                    : undefined
                }
                onChange={(percent) => change({ percent })}
              />
            ) : (
              <MoneyField
                label="Amount"
                required
                value={draft.amount}
                min={-100_000_000_00}
                max={100_000_000_00}
                readOnly={readOnly}
                fault={shown.amount}
                onChange={(next, fault) => {
                  change({ amount: next });
                  setTypedWrong((before) => ({ ...before, amount: fault !== null }));
                }}
              />
            )}
          </div>
          {draft.ProcNum !== null && !readOnly ? (
            <div className={styles.ways}>
              <Segments
                label="Counted as"
                value={draft.isPercent ? "percent" : "fixed"}
                segments={[
                  { value: "fixed", text: "Fixed Amount" },
                  { value: "percent", text: "% of Fee", hint: "Percent of Fee" },
                ]}
                onChange={(way) => {
                  setTypedWrong((before) => ({ ...before, amount: false }));
                  // The dollars that a percent came to stay. An amount is no percent, so that begins empty.
                  change(
                    way === "fixed" ? { isPercent: false, amount } : { isPercent: true, percent: "", amount: null },
                  );
                }}
              />
            </div>
          ) : (
            <span />
          )}
          <DateField
            label="Adjustment Date"
            required
            value={draft.day}
            fault={shown.day}
            readOnly={readOnly}
            onChange={(day, fault) => {
              change({ day });
              setTypedWrong((before) => ({ ...before, day: fault !== null }));
            }}
          />
          <PickField
            label="Provider"
            none="None"
            value={draft.ProvNum}
            choices={providers}
            readOnly={readOnly || isKept}
            onChange={(ProvNum) => change({ ProvNum })}
          />
          {draft.ProcNum === null && (
            <DateField
              label="Procedure Date"
              value={draft.procDay}
              readOnly={readOnly}
              onChange={(procDay, fault) => {
                change({ procDay });
                setTypedWrong((before) => ({ ...before, procDay: fault !== null }));
              }}
            />
          )}
          {hasClinics && (
            <PickField
              label="Clinic"
              none="Unassigned"
              value={draft.ClinicNum}
              choices={clinics}
              canBeNone={clinicList?.may(0) || base.ClinicNum === null}
              readOnly={readOnly || isKept}
              onChange={(ClinicNum) => change({ ClinicNum })}
            />
          )}
        </Fields>
        {isKept && !readOnly && (
          <div className={styles.part}>
            <p className={styles.quiet}>
              This adjustment is attached to a procedure, so provider{hasClinics && " and clinic"} should not be edited.
            </p>
            <Button {...rights.missing("Setup")} onPress={() => setEditsAnyway(true)}>
              Edit Anyway
            </Button>
          </div>
        )}
        <Card
          title={isChoosing ? "Select Procedure" : "Procedure"}
          level={3}
          actions={
            !isChoosing &&
            !readOnly &&
            (draft.ProcNum === null ? (
              <Button {...holding(hold)} onPress={() => setChoosing(true)}>
                Attach
              </Button>
            ) : (
              <Button {...holding(hold)} onPress={detach}>
                Detach
              </Button>
            ))
          }
        >
          <div className={styles.part}>
            {isChoosing ? (
              <SelectProcedure PatNum={PatNum} lists={lists} onChoose={attach} onCancel={() => setChoosing(false)} />
            ) : draft.ProcNum === null ? (
              <p className={styles.quiet}>None attached.</p>
            ) : procedure ? (
              <Figures of={procedure} adjustment={signed(amount ?? 0, type)} lists={lists} />
            ) : figuresError ? (
              <>
                <p className={styles.fault}>{wordsOf(figuresError)}</p>
                <Button onPress={again}>Retry</Button>
              </>
            ) : (
              <Loading />
            )}
            <Fault text={shown.procedure} />
          </div>
        </Card>
        <NoteField
          kind="Adjustment"
          label="Note"
          rows={3}
          value={draft.note}
          readOnly={readOnly}
          onChange={(note) => change({ note })}
        />
        {stored?.DateEntry && (
          <Facts facts={[{ name: "Entry Date", value: shortDate(stored.DateEntry.slice(0, 10)) }]} />
        )}
      </div>
    </Panel>
  );
}

const holding = (hold: ReturnType<typeof holdOf>): Blocked =>
  hold
    ? {
        why: "Procedures cannot be attached to adjustments unless all payments or payment plans for the adjustment are removed.",
      }
    : {};

const Fault = ({ text }: { text: string | undefined }) =>
  text ? (
    <p role="alert" className={styles.fault}>
      {text}
    </p>
  ) : null;

/** The arithmetic of the procedure. Each amount is the API's, and the last is what it says is left with this adjustment on top. */
function Figures({
  of,
  adjustment,
  lists,
}: {
  of: NonNullable<Window["Procedure"]>;
  adjustment: number;
  lists: Lists;
}) {
  const tooth = toothShown(of.ToothNum, lists.numbering);
  const figures: readonly (readonly [string, number])[] = [
    ["Write-offs", -toCents(of.WriteOff)],
    ["Ins Paid", -toCents(of.InsPaid)],
    ["Ins Est", -toCents(of.InsEst)],
    ["Adjustments", toCents(of.Adjusted)],
    ["Patient Paid", -toCents(of.PatientPaid)],
    ["This Adjustment", adjustment],
  ];
  return (
    <>
      <p>
        {[shortDate(of.ProcDate), lists.provider(of.ProvNum), tooth && `tooth ${tooth}`, procedureName(of, lists)]
          .filter(Boolean)
          .join(" \u00b7 ")}
      </p>
      <dl className={styles.figures}>
        <dt>Fee</dt>
        <dd>{showMoney(toCents(of.Fee))}</dd>
        {figures
          .filter(([, amount]) => amount !== 0)
          .map(([name, amount]) => [<dt key={name}>{name}</dt>, <dd key={`${name} amount`}>{showMoney(amount)}</dd>])}
        <dt className={styles.left}>Remaining</dt>
        <dd className={styles.left}>{dollars(toDollars(toCents(of.PatientPortion) + adjustment))}</dd>
      </dl>
    </>
  );
}
