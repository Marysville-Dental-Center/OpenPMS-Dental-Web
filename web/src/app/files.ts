// SPDX-License-Identifier: AGPL-3.0-or-later
// A file for the page to show: a signed plan, a statement. It comes with the page's own request, as a plain link would lack its headers, and
// stays in no memory beside the part that shows it.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask, type Paper, readPaper } from "../api/client";
import type { Operations } from "../api/types";
import { useAsk } from "../ui/Dialog";

/** A file as a text, for where it goes in a body of JSON. */
export async function base64Of(file: Blob): Promise<string> {
  let text = "";
  for (const one of new Uint8Array(await file.arrayBuffer())) text += String.fromCharCode(one);
  return btoa(text);
}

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
  return useBlob(inputs, async (given, signal) => {
    const read = ask as (name: N, inputs: unknown, options: object) => Promise<{ data: Blob }>;
    return (await read(name, given, { signal })).data;
  });
}

/** The same for a paper that the web server draws: `usePaper({ Claims: [71, 72] })`. To show and print one: `useOpenPaper` in paper.tsx. */
export const usePaper = (paper: Paper | null): ReadFile =>
  useBlob(paper, (given, signal) => readWholePaper(given, { signal }));

/** A paper as a PDF. Where a file was kept of it, that one is the paper (`isFiled`). */
export async function readWholePaper(paper: Paper, options: { signal?: AbortSignal } = {}): Promise<Blob> {
  try {
    return await readPaper(paper, options);
  } catch (error) {
    const DocNum = filedAs(error);
    if (DocNum === undefined) throw error;
    // Who may open the sheet may open its PDF, also without the right to all images.
    const Query = "StoredSheet" in paper ? { Query: { SheetNum: paper.StoredSheet } } : {};
    const { data } = await ask("getDocumentFile", { Path: { DocNum }, ...Query }, options);
    filed.add(data);
    return data;
  }
}

/** Texts that would end before they do on the paper, as the server names them. None: it is refused for something else. */
export const cutIn = (error: unknown): readonly string[] => {
  const { Fields } = (error instanceof ApiError && error.code === "paper_cut" ? error.problem : {}) as {
    Fields?: readonly string[];
  };
  return Fields ?? [];
};

/** As `readWholePaper`, for a paper that is filed or sent and that nobody sees before: asks first if a part of a text would be missing on it. */
export function useWholePaper(): typeof readWholePaper {
  const confirm = useAsk();
  return useCallback(
    async (paper, options) => {
      try {
        return await readWholePaper(paper, options);
      } catch (error) {
        const fields = cutIn(error).join(", ");
        const text = `A part of this text will be missing in the PDF, because it doesn't fit into its field: ${fields}. It fits when the text is shorter, or when the field is made larger or its font smaller in Setup, Sheets.`;
        if (!fields || !(await confirm({ title: "Make the PDF anyway?", text, yes: "Make the PDF", no: "Cancel" })))
          throw error;
        return readWholePaper({ ...paper, Cut: true } as Paper, options);
      }
    },
    [confirm],
  );
}

/** A sheet whose PDF was filed, and a signed treatment plan: the file is the paper, and none is drawn anew. */
function filedAs(error: unknown): number | undefined {
  if (!(error instanceof ApiError) || !["sheet_filed", "treat_plan_signed"].includes(error.code)) return undefined;
  const { DocNum } = error.problem as { DocNum?: unknown };
  return typeof DocNum === "number" ? DocNum : undefined;
}
const filed = new WeakSet<Blob>();
/** Whether this is the file that was kept, and not one that was drawn now. */
export const isFiled = (file: Blob): boolean => filed.has(file);

function useBlob<T extends object>(
  inputs: T | null,
  read: (inputs: T, signal: AbortSignal) => Promise<Blob>,
): ReadFile {
  const text = inputs === null ? null : JSON.stringify(inputs);
  const [attempt, setAttempt] = useState(0);
  const question = useMemo(() => (text === null ? null : { text, attempt }), [text, attempt]);
  const [got, setGot] = useState<{ of: object; file: Blob | null; error: unknown } | null>(null);
  const last = useRef(read);
  last.current = read;
  useEffect(() => {
    if (!question) return;
    const stop = new AbortController();
    const done = (file: Blob | null, error: unknown) => {
      if (!stop.signal.aborted) setGot({ of: question, file, error });
    };
    last.current(JSON.parse(question.text), stop.signal).then(
      (file) => done(file, null),
      (error: unknown) => done(null, error),
    );
    return () => stop.abort();
  }, [question]);
  // Never the file before, under another one's name.
  const own = got?.of === question ? got : null;
  return {
    file: own?.file ?? null,
    error: own?.error ?? null,
    isReading: question !== null && own === null,
    retry: useCallback(() => setAttempt((count) => count + 1), []),
  };
}
