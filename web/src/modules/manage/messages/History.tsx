// SPDX-License-Identifier: AGPL-3.0-or-later
// What was sent: what is open, and with Include Acknowledged the others of the last days too.
import { Button } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { CheckField, TextField } from "../../../ui/Field";
import { PickField } from "../../../ui/PickField";
import { Nothing } from "../../../ui/States";
import styles from "./Messages.module.css";
import { elementsOf, type Message, shownOf, textOf, whenText } from "./messages";
import type { Messages } from "./useMessages";

export interface Filter {
  withAcked: boolean;
  /** As typed: "1" is today. */
  days: string;
  toUser: string | null;
}
export const usualFilter: Filter = { withAcked: false, days: "1", toUser: null };
/** `undefined`: it is no number of days. */
export const daysOf = ({ withAcked, days }: Filter): number | null | undefined => {
  if (!withAcked) return null;
  return /^\d{1,3}$/.test(days.trim()) && Number(days) > 0 ? Number(days) : undefined;
};

export function Filters({
  of,
  filter,
  onChange,
}: {
  of: Messages;
  filter: Filter;
  onChange: (filter: Filter) => void;
}) {
  const users = elementsOf(of.elements, "User").map(({ SigText }) => SigText);
  return (
    <div className={styles.filters}>
      <CheckField
        label="Include Acknowledged"
        checked={filter.withAcked}
        onChange={(withAcked) => onChange({ ...filter, withAcked, days: "1" })}
      />
      {filter.withAcked && (
        <TextField
          label="Days"
          letters={4}
          inputMode="numeric"
          value={filter.days}
          fault={daysOf(filter) === undefined ? "Invalid number. Usually 1 or 2." : null}
          onChange={(days) => onChange({ ...filter, days })}
        />
      )}
      <PickField
        label="To User"
        none="all"
        canBeNone
        value={filter.toUser}
        choices={[...new Set(users)].filter(Boolean).map((value) => ({ value, text: value }))}
        onChange={(toUser) => onChange({ ...filter, toUser })}
      />
    </div>
  );
}

const between = ({ FromUser, ToUser }: Message): string =>
  [FromUser && `from ${FromUser}`, ToUser && `to ${ToUser}`].filter(Boolean).join(" ");

export function History({ of, filter }: { of: Messages; filter: Filter }) {
  const today = useToday();
  const days = daysOf(filter) ?? null;
  const rows = shownOf(of.messages, { days, toUser: filter.toUser, today });
  const open = rows.filter((one) => !one.AckDateTime).map((one) => one.SigMessageNum ?? 0);
  if (rows.length === 0) return <Nothing>No messages.</Nothing>;
  return (
    <>
      <ul className={styles.history} aria-label="Messages">
        {rows.map((one) => {
          const text = textOf(one, of.elements);
          const sent = [between(one), whenText(one.MessageDateTime, today)].filter(Boolean).join(", ");
          return (
            <li key={one.SigMessageNum}>
              <div>
                {one.AckDateTime ? <span>{text}</span> : <strong>{text}</strong>}
                <small>{one.AckDateTime ? `${sent} · Ack'd ${whenText(one.AckDateTime, today)}` : sent}</small>
              </div>
              {!one.AckDateTime && (
                <Button
                  busy={of.isBusy}
                  aria={{ "aria-label": `Ack ${text}` }}
                  onPress={() => void of.ack([one.SigMessageNum ?? 0])}
                >
                  Ack
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {open.length > 1 && (
        <div>
          <Button busy={of.isBusy} onPress={() => void of.ack(open)}>{`Ack all ${open.length}`}</Button>
        </div>
      )}
    </>
  );
}
