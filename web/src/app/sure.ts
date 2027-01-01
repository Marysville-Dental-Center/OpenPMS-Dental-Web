// SPDX-License-Identifier: AGPL-3.0-or-later
// The question before something is deleted, for records whose version isn't on the page. The version is read before the question, and only what
// was looked at is deleted: what a colleague enters while the question stands makes another version, and the API refuses then.
import { useCallback } from "react";
import type { Question } from "../ui/Dialog";
import { useAsk } from "../ui/Dialog";
import { useTell } from "./notice";

interface Read<T> {
  data: T;
  etag: string | null;
}

/**
 * `const now = await sure({ title: "Delete this note?", ... }, () => ask("getTaskNote", { Path }), ({ Note }) => Note === note.Note)`, then
 * `if (now) await erase.save({ Path }, { etag: now.etag })`. Null: somebody said no, or it is another one by now than the page shows, which was
 * said. What the read throws is for the caller.
 */
export function useSure() {
  const ask = useAsk();
  const tell = useTell();
  return useCallback(
    async <T>(
      question: Question,
      read: () => Promise<Read<T>>,
      isAsShown: (now: T) => boolean,
    ): Promise<Read<T> | null> => {
      const now = await read();
      if (!isAsShown(now.data)) {
        tell({
          kind: "warning",
          text: "Someone else has changed this just now, so nothing was done. Close it, look at it, and do it again.",
        });
        return null;
      }
      return (await ask(question)) ? now : null;
    },
    [ask, tell],
  );
}
