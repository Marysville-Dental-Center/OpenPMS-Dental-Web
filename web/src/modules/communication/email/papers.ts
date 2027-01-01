// SPDX-License-Identifier: AGPL-3.0-or-later
// Papers that somebody wants to send: each is made as the panel opens, and given to the practice's e-mail attachments under its name. One that
// fails is named with its reason, and can be tried again.
import { useEffect, useRef, useState } from "react";
import { ApiError, type Paper } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { readWholePaper } from "../../../app/files";
import type { EmailAttach } from "../../../app/panels";
import type { Saved } from "../../../app/saving";
import { attachForm, kindOf } from "./images";
import type { Source } from "./message";
import { wordsOf } from "./words";

export type PaperAttach = Extract<EmailAttach, { paper: object }>;
export const papersIn = (attach: readonly EmailAttach[]): readonly PaperAttach[] =>
  attach.filter((one) => "paper" in one);

/**
 * Which paper the web server makes for it. Null: none yet that shows what is stored, and another one never goes in its place. The paper of a
 * treatment plan is a sheet, and those are filled anew from the records; a plan whose signed copy is kept comes by its `DocNum`.
 */
export const paperOf = ({ paper }: PaperAttach): Paper | null =>
  // The one that is filed, else as it is drawn now.
  paper.kind === "Statement"
    ? { Statement: paper.StatementNum }
    : paper.kind === "Sheet"
      ? { StoredSheet: paper.SheetNum }
      : null;

export type Making =
  | { is: "waiting"; attach: PaperAttach }
  | { is: "made"; attach: PaperAttach; file: Blob; ActualFileName: string }
  | { is: "failed"; attach: PaperAttach; why: string; canRetry: boolean };

const beginning = (attach: PaperAttach): Making =>
  paperOf(attach)
    ? { is: "waiting", attach }
    : {
        is: "failed",
        attach,
        why: "It can't be made here yet. Send it from the Windows app, or add the file.",
        canRetry: false,
      };
const noPdf = {
  type: "",
  title: "No paper came",
  detail: "What the server answered is no PDF.",
  status: 0,
  code: "no_pdf",
};

export function usePapers({
  attach,
  upload,
  onMade,
}: {
  attach: readonly PaperAttach[];
  upload: (inputs: Pick<Operations["uploadEmailAttach"], "Body">) => Promise<Saved<"uploadEmailAttach">>;
  /** It is among the practice's attachments now. */
  onMade: (file: Source) => void;
}) {
  const [all, setAll] = useState<readonly Making[]>(() => attach.map(beginning));
  const now = useRef({ upload, onMade });
  now.current = { upload, onMade };
  const first = all.find(({ is }) => is === "waiting")?.attach;
  // One after the other, so that they stand in the order in which they were given.
  useEffect(() => {
    const paper = first && paperOf(first);
    if (!paper) return;
    const stop = new AbortController();
    const become = (next: Making) => setAll((before) => before.map((one) => (one.attach === first ? next : one)));
    const run = async () => {
      const file = await readWholePaper(paper, { signal: stop.signal });
      if ((await kindOf(file)) !== "pdf") throw new ApiError(noPdf, null);
      const Body = await attachForm(new File([file], first.name, { type: "application/pdf" }));
      if (stop.signal.aborted) return;
      const kept = await now.current.upload({ Body });
      if (stop.signal.aborted) return;
      if (!kept.ok) throw kept.error;
      const { ActualFileName } = kept.data;
      become({ is: "made", attach: first, file, ActualFileName });
      now.current.onMade({ DisplayedFileName: first.name, ActualFileName });
    };
    run().catch((error: unknown) => {
      if (!stop.signal.aborted) become({ is: "failed", attach: first, why: wordsOf(error), canRetry: true });
    });
    return () => stop.abort();
  }, [first]);
  return {
    all,
    isMaking: first !== undefined,
    retry: (again: PaperAttach) =>
      setAll((before) => before.map((one) => (one.attach === again ? beginning(again) : one))),
  };
}
