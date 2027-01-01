// SPDX-License-Identifier: AGPL-3.0-or-later
// Papers that somebody wants to send: each is made as the panel opens, and given to the practice's e-mail attachments under its name. One that
// fails is named with its reason, and can be tried again.
import { useEffect, useRef, useState } from "react";
import { ApiError, type Paper } from "../../../api/client";
import type { Operations } from "../../../api/types";
import { type readWholePaper, useWholePaper } from "../../../app/files";
import type { EmailAttach } from "../../../app/panels";
import type { Saved } from "../../../app/saving";
import { attachForm, kindOf } from "./images";
import type { Source } from "./message";
import { wordsOf } from "./words";

export type PaperAttach = Extract<EmailAttach, { paper: object }>;
export const papersIn = (attach: readonly EmailAttach[]): readonly PaperAttach[] =>
  attach.filter((one) => "paper" in one);

/** As the web server draws it. A statement is the one that is filed, else as it is drawn now; a sheet is as it is stored. */
const drawnOf = (paper: Exclude<PaperAttach["paper"], { kind: "Made" }>): Paper => {
  if (paper.kind === "Statement") return { Statement: paper.StatementNum };
  return paper.kind === "DepositSlip" ? { Deposit: paper.DepositNum } : { StoredSheet: paper.SheetNum };
};
/** What is attached, as a PDF. */
const fileOf = async ({ paper }: PaperAttach, read: typeof readWholePaper, signal: AbortSignal): Promise<Blob> =>
  paper.kind === "Made" ? paper.file : read(drawnOf(paper), { signal });

export type Making =
  | { is: "waiting"; attach: PaperAttach }
  | { is: "made"; attach: PaperAttach; file: Blob; ActualFileName: string }
  | { is: "failed"; attach: PaperAttach; why: string };

const beginning = (attach: PaperAttach): Making => ({ is: "waiting", attach });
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
  const read = useWholePaper();
  const now = useRef({ upload, onMade, read });
  now.current = { upload, onMade, read };
  const first = all.find(({ is }) => is === "waiting")?.attach;
  // One after the other, so that they stand in the order in which they were given.
  useEffect(() => {
    if (!first) return;
    const stop = new AbortController();
    const become = (next: Making) => setAll((before) => before.map((one) => (one.attach === first ? next : one)));
    const run = async () => {
      const file = await fileOf(first, now.current.read, stop.signal);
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
      if (!stop.signal.aborted) become({ is: "failed", attach: first, why: wordsOf(error) });
    });
    return () => stop.abort();
  }, [first]);
  return {
    all,
    /** The message went out with these files. */
    sent: (files: readonly Source[]) => {
      for (const one of all)
        if (one.is === "made" && one.attach.paper.kind === "Made")
          if (files.some(({ ActualFileName }) => ActualFileName === one.ActualFileName)) one.attach.paper.onSent?.();
    },
    isMaking: first !== undefined,
    retry: (again: PaperAttach) =>
      setAll((before) => before.map((one) => (one.attach === again ? beginning(again) : one))),
  };
}
