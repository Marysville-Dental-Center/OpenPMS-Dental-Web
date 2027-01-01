// SPDX-License-Identifier: AGPL-3.0-or-later
// Credit Card Edit: what is known of a saved card, and its recurring charge. A new expiration is told to the card company first, where it needs that.
import { useState } from "react";
import { ApiError } from "../../../api/client";
import { useClinicHere } from "../../../app/clinicHere";
import { useApi } from "../../../app/data";
import { useForm } from "../../../app/form";
import { hasFeature } from "../../../app/picking/server";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField, SwitchField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { Panel, Section } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { amount, date, nameLF } from "../words";
import {
  type CardFields,
  cardBody,
  cardFaults,
  cardFields,
  cardText,
  companiesOf,
  features,
  fixedFields,
  frequencyOf,
  frequencyText,
  hasProcessor,
  isBank,
  newCardBody,
  nextCharge,
  otherCardFor,
  type SavedCard,
  showsAccountType,
  type WeekDay,
  type Which,
  weekDays,
  whichNames,
  whoIsAsked,
  withoutCharge,
} from "./cards";
import styles from "./cards.module.css";
import { useCardSaves } from "./saves";

const title = "Credit Card Edit";

interface Given {
  PatNum: number;
  lists: Lists;
  onDelete?: ((card: SavedCard, etag: string) => Promise<boolean>) | undefined;
  onClose: () => void;
}
/** One that is stored, or `copies`: the same card once more, with a recurring charge of its own. */
export function EditCard({
  CreditCardNum,
  copies = false,
  ...given
}: Given & { CreditCardNum: number; copies?: boolean }) {
  const card = useApi("getCreditCard", { Path: { CreditCardNum } });
  if (card.data)
    return (
      <Form
        {...given}
        card={copies ? withoutCharge(card.data.data) : card.data.data}
        etag={card.data.etag ?? undefined}
        copyOf={copies ? CreditCardNum : undefined}
        readAgain={async () => {
          const { data, error } = await card.refetch();
          if (error instanceof ApiError && error.status === 404) return null;
          return data && { fields: cardFields(data.data), etag: data.etag ?? undefined };
        }}
      />
    );
  return (
    <Panel title={title} onClose={given.onClose}>
      {card.error ? (
        <Failed title="The card cannot be shown now." onRetry={() => void card.refetch()}>
          <p>{wordsOf(card.error)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
/** One that no card company has: for the note of it. Where the practice allows that. */
export const NewCard = (given: Given) => <Form {...given} readAgain={async () => undefined} />;

function Form({
  PatNum,
  card,
  etag,
  copyOf,
  lists,
  readAgain,
  onDelete,
  onClose,
}: Given & {
  card?: SavedCard;
  etag?: string | undefined;
  copyOf?: number | undefined;
  readAgain: Parameters<typeof useForm<CardFields>>[0]["readAgain"];
}) {
  const ask = useAsk();
  const today = useToday();
  const saves = useCardSaves();
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const all = useApi("listCreditCards", { Query: { PatNum, WithPayPlans: true } }).data?.data;
  const isNew = !card || copyOf !== undefined;
  const canRecur = hasProcessor(lists);
  const fixed = card && copyOf === undefined ? fixedFields(lists) : { expires: false, Zip: false };
  const ofBank = card !== undefined && isBank(card);
  const [stored] = useState(() => cardFields(card ?? {}));
  /** A new card belongs to the clinic one works in. */
  const here = useClinicHere();

  const form = useForm<CardFields>({
    stored: { fields: card ? cardFields(card) : stored, etag },
    isNew,
    check: (mine, before) => cardFaults(mine, copyOf ? cardFields({}) : before, { today, isBank: ofBank, canRecur }),
    send: async (mine, _, version) => {
      if (isNew || !card) {
        if (here === undefined) {
          form.say("The clinic that you work in isn't known yet. It is chosen in the header.");
          return null;
        }
        return await saves.create(
          newCardBody(PatNum, mine, { copyOf: copyOf === undefined ? undefined : card, ClinicNum: here, canRecur }),
        );
      }
      const body = cardBody(mine, form.before, canRecur);
      const save = (asksCompany: boolean) => saves.update(card.CreditCardNum, body, version ?? "", { asksCompany });
      const asked = body.CCExpiration === undefined ? "nobody" : whoIsAsked(card, lists, "expiration");
      if (asked === "nobody") return await save(false);
      if (asked === "workstation") {
        form.say(
          "X-Charge has to be told the new expiration. Change it in the Windows app, on a computer with X-Charge.",
        );
        return null;
      }
      const isServed = hasFeature(parts, "/creditcards", features.expiration);
      const told = isServed ? await save(true) : null;
      const isOfCompany =
        told &&
        !told.ok &&
        told.error instanceof ApiError &&
        ["by_workstation", "processor_refused", "processor_unclear"].includes(told.error.code ?? "");
      if (told && !isOfCompany) return told;
      const why = told && !told.ok ? wordsOf(told.error) : "The server doesn't ask this card company.";
      const isSure = await ask({
        title: "Change the card here all the same?",
        text: `${why} The card company does not have the new expiration, so the next charge may be refused.`,
        yes: "Change it here",
      });
      return isSure ? await save(false) : null;
    },
    readAgain,
  });
  const { mine, faults, take, set } = form;
  // Another rhythm needs a start of its own.
  const turn = (change: Partial<CardFields>) => set({ ...change, DateStart: null });
  const plans = (all?.PayPlans ?? []).filter((one) => one.PayPlanNum);
  const nameOfPlan = (PatNumOf: number) => nameLF(all?.Patients?.find((one) => one.PatNum === PatNumOf));
  const next = nextCharge(frequencyOf(mine), mine.DateStart, mine.DateStop, today);
  const codes = lists.all("ProcedureCodes");
  const textOf = (code: string) => {
    const found = lists.find("ProcedureCodes", "ProcCode", code);
    return [code, found?.LaymanTerm || found?.Descript].filter(Boolean).join(", ");
  };
  /** Of those that are added here. The server asks about them at Save as well. */
  const paidTwice = mine.Procedures.filter((code) => isNew || !form.before.Procedures.includes(code)).flatMap(
    (code) => {
      const other = otherCardFor(code, isNew ? 0 : card.CreditCardNum, all?.Items ?? [], today);
      return other
        ? [`${code} is on ${cardText(other)} already: with both cards the patient is charged twice for it.`]
        : [];
    },
  );
  const save = async () => {
    const isSaved = await form.save();
    if (isSaved) onClose();
    return isSaved;
  };
  return (
    <Panel
      title={copyOf ? "Reuse Existing Card" : title}
      about={card && [cardText(card), companiesOf(card)].filter(Boolean).join(", ")}
      onClose={onClose}
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={save}
      message={
        form.trouble && (
          <Bar kind="danger" onClose={() => form.say("")}>
            {form.trouble}
          </Bar>
        )
      }
      buttons={
        card &&
        !copyOf &&
        onDelete && (
          <Button kind="danger" onPress={() => void onDelete(card, etag ?? "").then((isGone) => isGone && onClose())}>
            Delete
          </Button>
        )
      }
    >
      <Fields>
        <TextField
          label="Last four digits"
          value={mine.four}
          readOnly={copyOf !== undefined || card?.HasToken === true}
          fault={faults.four}
          hint="Never the whole number"
          onChange={(text) => take("four")(text.replace(/\D/g, "").slice(0, 4))}
        />
        <TextField
          label="Exp (MMYY)"
          value={mine.expires}
          fault={faults.expires}
          onChange={(text) => take("expires")(text.slice(0, 5))}
          readOnly={copyOf !== undefined || fixed.expires}
        />
        <TextField label="Address" value={mine.Address} onChange={take("Address")} />
        <TextField label="Zip" value={mine.Zip} readOnly={fixed.Zip} onChange={take("Zip")} />
        {card && showsAccountType(lists) && (
          <TextField label="Account Type" value={ofBank ? "ACH" : "Credit Card"} readOnly onChange={() => {}} />
        )}
        {card && lists.hasClinics && (
          <TextField label="Clinic" value={lists.clinic(card.ClinicNum)?.Abbr ?? "None"} readOnly onChange={() => {}} />
        )}
      </Fields>
      {card?.CardHolderName && <p className={styles.quiet}>{`Cardholder: ${card.CardHolderName}`}</p>}
      {canRecur && (
        <Section
          title="Authorized Recurring Charges"
          actions={
            <SwitchField
              label="Is Recurring Active"
              checked={mine.IsRecurringActive}
              onChange={take("IsRecurringActive")}
            />
          }
        >
          <Fields>
            <PickField
              label="Payment Plan"
              none="None"
              canBeNone
              value={mine.PayPlanNum}
              choices={plans.map((one) => ({
                value: one.PayPlanNum ?? 0,
                text: [date(one.Date), amount(one.TotalCost), one.PatNum !== PatNum && nameOfPlan(one.PatNum)]
                  .filter(Boolean)
                  .join(", "),
              }))}
              onChange={take("PayPlanNum")}
            />
            <MoneyField
              label="Charge Amount"
              value={mine.amount || null}
              fault={faults.amount}
              onChange={(value, fault) => take("amount")(value ?? 0, fault)}
            />
            <DateField
              label="Date Start"
              value={mine.DateStart}
              fault={faults.DateStart}
              onChange={(day, fault) => {
                take("DateStart")(day, fault);
                // The day that it begins on is the day it comes back on, unless somebody has chosen others.
                if (day && !mine.isByWeekDay && mine.days.length === 0) set({ days: [Number(day.slice(8, 10))] });
              }}
            />
            <DateField label="Date Stop" value={mine.DateStop} fault={faults.DateStop} onChange={take("DateStop")} />
            <PickField
              label="Payment Type Override"
              none="Use Default"
              canBeNone
              value={mine.PaymentType}
              choices={lists
                .defs("PaymentTypes")
                .filter((one) => !one.IsHidden || one.DefNum === mine.PaymentType)
                .map((one) => ({ value: one.DefNum, text: one.ItemName }))}
              onChange={take("PaymentType")}
            />
            <TextField label="Next Charge Date" value={date(next)} readOnly onChange={() => {}} />
          </Fields>
          {form.before.DateStart && mine.DateStart !== form.before.DateStart && (
            <p className={styles.quiet}>{`Previous Start Date: ${date(form.before.DateStart)}`}</p>
          )}
          <Segments
            label="Charge Frequency"
            value={mine.isByWeekDay ? "week" : "month"}
            segments={[
              { value: "month", text: "Fixed day of month" },
              { value: "week", text: "Fixed week day" },
            ]}
            onChange={(value) => turn({ isByWeekDay: value === "week" })}
          />
          {mine.isByWeekDay ? (
            <Fields>
              <PickField<Which>
                label="Frequency"
                value={mine.which}
                choices={(Object.keys(whichNames) as Which[]).map((value) => ({ value, text: whichNames[value] }))}
                onChange={(which) => which && turn({ which })}
              />
              <PickField<WeekDay>
                label="Day"
                value={mine.weekDay}
                choices={weekDays.map((value) => ({ value, text: value }))}
                onChange={(weekDay) => weekDay && turn({ weekDay })}
              />
            </Fields>
          ) : (
            <div className={styles.days}>
              {mine.days.map((day) => (
                <Button
                  key={day}
                  icon="close"
                  onPress={() => turn({ days: mine.days.filter((one) => one !== day) })}
                >{`Day ${day}`}</Button>
              ))}
              <PickField
                label="Add Day"
                none="Add Day"
                canBeNone
                value={null}
                choices={Array.from({ length: 31 }, (_, index) => index + 1)
                  .filter((day) => !mine.days.includes(day))
                  .map((day) => ({ value: day, text: String(day) }))}
                onChange={(day) => day && turn({ days: [...mine.days, day].toSorted((one, other) => one - other) })}
              />
            </div>
          )}
          {faults.days && <Bar kind="danger">{faults.days}</Bar>}
          <p className={styles.quiet}>{frequencyText(frequencyOf(mine))}</p>
          {lists.isOn("RecurringChargesAllowedWhenNoPatBal") && (
            <CheckField
              label="Run charge even if no family balance present"
              checked={mine.CanChargeWhenNoBal}
              onChange={take("CanChargeWhenNoBal")}
            />
          )}
          <NoteField kind="FinancialNotes" label="Note" value={mine.Note} onChange={take("Note")} />
          <Button
            kind="subtle"
            onPress={() => set({ amount: 0, DateStart: null, DateStop: null, Note: "", PayPlanNum: null })}
          >
            Clear the recurring charge
          </Button>
        </Section>
      )}
      {canRecur && (
        <Section title="Authorized Procedures">
          <div className={styles.days}>
            {mine.Procedures.map((code) => (
              <Button
                key={code}
                icon="close"
                onPress={() => set({ Procedures: mine.Procedures.filter((one) => one !== code) })}
              >
                {textOf(code)}
              </Button>
            ))}
          </div>
          <PickField
            label="Add Procedure"
            none="None"
            canBeNone
            value={null}
            hint={paidTwice.join(" ") || undefined}
            choices={codes
              .filter((one) => !mine.Procedures.includes(one.ProcCode))
              .map((one) => ({ value: one.ProcCode, short: one.ProcCode, text: one.LaymanTerm || one.Descript }))}
            onChange={(code) => code && set({ Procedures: [...mine.Procedures, code] })}
          />
        </Section>
      )}
    </Panel>
  );
}
/** What is typed is a day at all: for the face of the card. */
export const isExpired = (card: SavedCard, today: string): boolean =>
  card.CCExpiration !== null && card.CCExpiration !== undefined && card.CCExpiration.slice(0, 7) < today.slice(0, 7);
