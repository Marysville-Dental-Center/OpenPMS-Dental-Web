// SPDX-License-Identifier: AGPL-3.0-or-later
// What the checks found in the claims, as long as the page is open.
import { useCallback, useRef, useState } from "react";
import { useSave } from "../../../app/saving";
import { type Checks, type Claim, takeChecks } from "./waiting";

export type Validated = { ok: true; checks: Checks } | { ok: false; error: unknown };

export function useChecks(): {
  checks: Checks;
  /** When the last check ended, in milliseconds. */
  checkedAt: number | null;
  isChecking: boolean;
  /** Checks these claims as they are now, and answers with all that is known. */
  validate: (claims: readonly Claim[]) => Promise<Validated>;
} {
  const { save, isSaving } = useSave("validateClaims");
  const [state, setState] = useState<{ checks: Checks; at: number | null }>({ checks: new Map(), at: null });
  const now = useRef(state.checks);
  const validate = useCallback(
    async (claims: readonly Claim[]): Promise<Validated> => {
      if (claims.length === 0) return { ok: true, checks: now.current };
      const answer = await save({ Body: { ClaimNums: claims.map(({ ClaimNum }) => ClaimNum) } });
      if (!answer.ok) return answer;
      now.current = takeChecks(now.current, claims, answer.data.Items);
      setState({ checks: now.current, at: Date.now() });
      return { ok: true, checks: now.current };
    },
    [save],
  );
  return { checks: state.checks, checkedAt: state.at, isChecking: isSaving, validate };
}
