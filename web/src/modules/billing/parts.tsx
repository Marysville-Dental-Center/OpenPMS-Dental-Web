// SPDX-License-Identifier: AGPL-3.0-or-later
// What the pages of Billing share.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useCallback } from "react";
import { usePatient } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import type { Day } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import type { MenuEntry } from "../../ui/Menu";
import { Failed } from "../../ui/States";
import styles from "./Billing.module.css";

/** What is there in the Windows app and not here yet stands in its place and says so. */
export const later = "In the Windows app.";
export const laterEntry = (text: string): MenuEntry => ({ text, why: later, onSelect: () => {} });

export function Trouble({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} {...(onRetry && { onRetry })}>
      <p>{text}</p>
    </Failed>
  );
}

/** What went wrong, for a bar: one line. */
export function wordsFor(error: unknown): string {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}

export const Needs = ({ title, permission }: { title: string; permission: string }) => (
  <div className={styles.page}>
    <PageHead title={title} />
    <p>{`You need the permission "${permission}".`}</p>
  </div>
);

/** A filter above a list: a part of the word is enough. */
export const Find = ({
  label,
  value,
  onChange,
  onDone,
  letters = 14,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Enter, or one leaves the field: for a list that the server filters. */
  onDone?: () => void;
  letters?: number;
}) => (
  <TextField
    type="search"
    label={label}
    labelHidden
    placeholder={label}
    letters={letters}
    value={value}
    onChange={onChange}
    {...(onDone && { onBlur: onDone, onKeyDown: ({ key }) => key === "Enter" && onDone() })}
  />
);

/** The days of a list. It is read anew when a day stands, not with each digit. */
export function Days({ from, to, onDays }: { from: Day; to: Day; onDays: (from: Day, to: Day) => void }) {
  return (
    <>
      <DateField label="From" value={from} onChange={() => {}} onDone={(day) => day && onDays(day, to)} />
      <DateField label="To" value={to} onChange={() => {}} onDone={(day) => day && onDays(from, day)} />
    </>
  );
}

/** The line below a list: how many there are, and their sums. */
export const Foot = ({ children }: { children: ReactNode }) => <div className={styles.foot}>{children}</div>;

export function useGo(): (address: string) => void {
  const router = useRouter();
  return useCallback((address) => router.history.push(address), [router]);
}

/** "Go to Account": the patient is selected, and everything goes along. */
export function useGoToAccount(): (PatNum: number | null) => void {
  const go = useGo();
  const { select } = usePatient();
  return useCallback(
    (PatNum) => {
      if (PatNum) void select(PatNum).then(() => go(`/patients/${PatNum}/account`));
    },
    [go, select],
  );
}
