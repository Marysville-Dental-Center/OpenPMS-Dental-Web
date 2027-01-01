// SPDX-License-Identifier: AGPL-3.0-or-later
// What the person may do, so that a button can say beforehand what is missing. The API decides; this only saves a vain try.
import { useMemo } from "react";
import type { Schemas } from "../api/types";
import type { Blocked } from "../ui/Button";
import { type Day, shortDate } from "../ui/dates";
import { useApi } from "./data";
import { permissions } from "./permissions.data";

export type Permission = keyof typeof permissions;

/** What the permission is asked for, where it depends on that. */
export interface About {
  /** The day of the record: some may change only what is newer than so many days. */
  day?: Day | undefined;
  /** What the permission can be limited to: a report, an adjustment type. */
  key?: number | undefined;
}

/** The words of the security window. The API may know a permission that this page doesn't. */
export const permissionName = (name: string): string => (permissions as Record<string, string>)[name] ?? name;

export const dateLimited = (name: string, limit: Day): string =>
  `The permission "${permissionName(name)}" reaches only to what is dated after ${shortDate(limit)}.`;

/** Nothing when it is allowed. Otherwise what a button says: `<Button {...missing("PaymentEdit", { day })}>`. */
export function missingIn(
  granted: readonly Schemas["AuthPermission"][],
  permission: Permission,
  { day, key }: About = {},
): Blocked {
  const fitting = granted.filter(
    (one) => one.PermType === permission && (key === undefined || !one.FKey || one.FKey === key),
  );
  if (fitting.length === 0) return { needs: permissionName(permission) };
  if (day === undefined || fitting.some((one) => !one.DateLimit || day > one.DateLimit)) return {};
  const [limit = ""] = fitting.map((one) => one.DateLimit ?? "").sort();
  return { why: dateLimited(permission, limit) };
}

/** Nothing when one of them is there. A right that reaches only to newer records is nearer than none, so that is what it says. */
export function missingAnyIn(
  granted: readonly Schemas["AuthPermission"][],
  permissions: readonly Permission[],
  about?: About,
): Blocked {
  const all = permissions.map((one) => missingIn(granted, one, about));
  return (
    all.find(({ needs, why }) => !needs && !why) ??
    all.find(({ why }) => why) ?? { needs: permissions.map(permissionName) }
  );
}

export interface Rights {
  /** False until the answer is there. Until then nothing counts as missing. */
  isKnown: boolean;
  missing: (permission: Permission, about?: About) => Blocked;
  /** Where any one of several is enough. What is missing then names them all. */
  missingAny: (permissions: readonly Permission[], about?: About) => Blocked;
  may: (permission: Permission, about?: About) => boolean;
}

export function useRights(): Rights {
  const granted = useApi("getAuthMe", {}).data?.data?.Permissions;
  return useMemo(() => {
    const missing: Rights["missing"] = (permission, about) => (granted ? missingIn(granted, permission, about) : {});
    return {
      isKnown: granted !== undefined,
      missing,
      missingAny: (permissions, about) => (granted ? missingAnyIn(granted, permissions, about) : {}),
      may: (permission, about) => {
        const { needs, why } = missing(permission, about);
        return !needs && !why;
      },
    };
  }, [granted]);
}
