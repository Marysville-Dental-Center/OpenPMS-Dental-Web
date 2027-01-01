// SPDX-License-Identifier: AGPL-3.0-or-later
// Which fields hold something that can't be read. A field for a day or an amount gives "nothing" for it, and nothing means something else in
// most of these forms: from the beginning, for everybody, no limit. So nothing goes out as long as one of them is wrong.
import { useMemo, useRef } from "react";

export const fixFirst = "Please fix data entry errors first.";

export interface WrongFields {
  /** What the field says with each change; null: it can be read. */
  note: (field: string, fault: string | null) => void;
  /** The page has filled these in by itself, or they are gone. Without a name all of them. */
  clear: (...fields: readonly string[]) => void;
  isAny: () => boolean;
}

export function useWrongFields(): WrongFields {
  const wrong = useRef(new Set<string>());
  return useMemo(
    () => ({
      note: (field, fault) => void (fault === null ? wrong.current.delete(field) : wrong.current.add(field)),
      clear: (...fields) => {
        if (fields.length === 0) wrong.current.clear();
        for (const field of fields) wrong.current.delete(field);
      },
      isAny: () => wrong.current.size > 0,
    }),
    [],
  );
}
