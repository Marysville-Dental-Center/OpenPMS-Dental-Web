// SPDX-License-Identifier: AGPL-3.0-or-later
// The accounts to choose from, the day up to which accounting is locked, and what one may change.
import { useMemo } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { type Permission, useRights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { type Day, shortDate } from "../../../ui/dates";
import type { Choice } from "../../../ui/PickField";
import { type Account, refusalOf } from "./ledger";

const none: readonly Account[] = [];

export function useAccounts() {
  const answer = useApi("listAccountChoices", { Query: { IncludeInactive: true } }, { keepsLast: true });
  const accounts = answer.data?.data.Items ?? none;
  const choices = useMemo<readonly Choice<number>[]>(
    () =>
      accounts.map(({ AccountNum = 0, Description = "", AcctType, Inactive }) => ({
        value: AccountNum,
        text: Description,
        about: AcctType,
        isHidden: Inactive,
      })),
    [accounts],
  );
  const accountOf = (num: number | null | undefined) => accounts.find(({ AccountNum }) => AccountNum === num);
  return {
    accounts,
    choices,
    isThere: answer.data !== undefined,
    readAgain: async () => (await answer.refetch()).data?.data.Items,
    accountOf,
    nameOf: (num: number | null | undefined): string => accountOf(num)?.Description ?? "",
  };
}

/** A transaction has its day: the permission may reach only so far back, and what is locked stays as it is. */
export function useLocked() {
  const { missing } = useRights();
  const lock = useApi("getAuthMe", {}).data?.data.Locks?.AccountingLockDate ?? null;
  return {
    lock,
    mayChange: (permission: Permission, day: Day | null): Blocked => {
      const blocked = missing(permission, { day: day ?? undefined });
      if (blocked.needs || blocked.why) return blocked;
      return lock && day && day <= lock ? { why: `Accounting is locked up to ${shortDate(lock)}.` } : {};
    },
  };
}

export const accountingWords = (error: unknown): string =>
  (error instanceof ApiError && refusalOf(error.code)) || wordsFor(error);
