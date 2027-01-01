// SPDX-License-Identifier: AGPL-3.0-or-later
// The form on paper as large as it is, moved by its offsets: one lays it over a printed one and sees what is off.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ask } from "../../../api/client";
import { useSave } from "../../../app/saving";
import { useSaid } from "../asking";
import styles from "./ClaimForm.module.css";
import { type Form, isPrinted } from "./form";
import { Printed } from "./Sheet";

interface Job {
  form: Form;
  isFilled: boolean;
  pictures: ReadonlyMap<string, string>;
}

/** The audit trail says that somebody had the print window open; whether paper came out, only the browser knows. */
export function usePrintForm(ClaimFormNum: number) {
  const [job, setJob] = useState<Job | null>(null);
  const { save } = useSave("logPrinting");
  const said = useSaid();
  const paper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!job) return;
    let isOver = false;
    const done = () => setJob(null);
    window.addEventListener("afterprint", done);
    const drawn = [...(paper.current?.querySelectorAll("img") ?? [])].map((one) => one.decode?.().catch(() => {}));
    void Promise.all(drawn).then(() => isOver || window.print());
    return () => {
      isOver = true;
      window.removeEventListener("afterprint", done);
      for (const address of job.pictures.values()) URL.revokeObjectURL(address);
    };
  }, [job]);
  const print = async (form: Form, isFilled: boolean) => {
    const noted = await save({ Body: { Kind: "ClaimForm", ClaimFormNum, Action: "Previewed" } });
    if (!noted.ok) return said(noted);
    const pictures = new Map<string, string>();
    for (const { picture } of form.PrintImages ? form.items : []) {
      if (!picture || isPrinted(picture) || pictures.has(picture)) continue;
      try {
        const Query = { Folder: "ClaimForms", Name: picture } as const;
        pictures.set(picture, URL.createObjectURL((await ask("getPracticeFile", { Query })).data));
      } catch {
        // As in the Windows app: a picture that is gone isn't printed.
      }
    }
    setJob({ form, isFilled, pictures });
  };
  return {
    print: (form: Form, isFilled: boolean) => void print(form, isFilled),
    paper:
      job &&
      createPortal(
        <div ref={paper} data-paper className={styles.paper}>
          <Printed {...job} />
        </div>,
        document.body,
      ),
  };
}
