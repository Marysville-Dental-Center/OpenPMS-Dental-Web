// SPDX-License-Identifier: AGPL-3.0-or-later
// A file for the page to show: a signed plan, a statement. It comes with the page's own request, as a plain link would lack its headers, and
// stays in no memory beside the part that shows it.
import { useCallback, useEffect, useMemo, useState } from "react";
import { ask } from "../api/client";
import type { Operations } from "../api/types";

/** The operations that answer a file. */
export type FileOperation = {
  [N in keyof Operations]: Operations[N]["Answer"] extends Blob ? N : never;
}[keyof Operations];

export interface ReadFile {
  file: Blob | null;
  /** For `troubleOf`. */
  error: unknown;
  isReading: boolean;
  retry: () => void;
}

/** `const { file, error, retry } = useFile("getDocumentFile", { Path: { DocNum } })`, for PdfViewer. `null` in place of the inputs: not yet. */
export function useFile<N extends FileOperation>(name: N, inputs: Omit<Operations[N], "Answer"> | null): ReadFile {
  const text = inputs === null ? null : JSON.stringify(inputs);
  const [attempt, setAttempt] = useState(0);
  const question = useMemo(() => (text === null ? null : { text, attempt }), [text, attempt]);
  const [read, setRead] = useState<{ of: object; file: Blob | null; error: unknown } | null>(null);
  useEffect(() => {
    if (!question) return;
    const stop = new AbortController();
    const done = (file: Blob | null, error: unknown) => {
      if (!stop.signal.aborted) setRead({ of: question, file, error });
    };
    (ask as (name: N, inputs: unknown, options: object) => Promise<{ data: Blob }>)(name, JSON.parse(question.text), {
      signal: stop.signal,
    }).then(
      ({ data }) => done(data, null),
      (error: unknown) => done(null, error),
    );
    return () => stop.abort();
  }, [name, question]);
  // Never the file before, under another one's name.
  const own = read?.of === question ? read : null;
  return {
    file: own?.file ?? null,
    error: own?.error ?? null,
    isReading: question !== null && own === null,
    retry: useCallback(() => setAttempt((count) => count + 1), []),
  };
}
