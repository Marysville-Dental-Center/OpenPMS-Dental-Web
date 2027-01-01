// SPDX-License-Identifier: AGPL-3.0-or-later
// What a page keeps in its address behind the "?": a day, a view, a filter. Numbers and days only, never a name.
import { useLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";

export type InAddress = Readonly<Record<string, string | undefined>>;

/**
 * `const [{ date }, setAddress] = useAddress()`. What is set to `undefined` goes away; what isn't named stays. Each is a step for the button
 * Back, unless it takes the place of the one before.
 */
export function useAddress(): readonly [InAddress, (changes: InAddress, how?: { replace?: boolean }) => void] {
  const router = useRouter();
  const search = useLocation({ select: (location) => location.searchStr });
  const values = useMemo(() => Object.fromEntries(new URLSearchParams(search)), [search]);
  const set = useCallback(
    (changes: InAddress, { replace = false } = {}) => {
      const { pathname, search: now } = router.history.location;
      const next = new URLSearchParams(now);
      for (const [name, value] of Object.entries(changes))
        if (value === undefined) next.delete(name);
        else next.set(name, value);
      const text = next.toString();
      const address = `${pathname}${text && `?${text}`}`;
      // Nobody leaves the page, so nobody has to be asked about what isn't saved on it.
      if (replace) router.history.replace(address, undefined, { ignoreBlocker: true });
      else router.history.push(address);
    },
    [router],
  );
  return [values, set];
}
