// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a page asks for what the API would refuse: whether the person has the permission.
import { useApi } from "../../app/data";
import { type Permission, useRights } from "../../app/rights";
import { type Blocked, blockedText } from "../../ui/Button";
import { Empty } from "../../ui/States";

/** What stands in the page's place, "" when nothing is missing. Undefined until that is known; when it can't be read, the API decides. */
export function useLock(permission: Permission): string | undefined {
  const isWaiting = useApi("getAuthMe", {}).isPending;
  const missing: Blocked = useRights().missing(permission);
  return isWaiting ? undefined : (blockedText(missing) ?? "");
}

/** In the place of a form or a panel. */
export const NotAuthorized = ({ lock }: { lock: string }) => (
  <Empty title="Not authorized">
    <p>{lock}</p>
  </Empty>
);
