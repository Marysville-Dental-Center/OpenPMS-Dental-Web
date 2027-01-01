// SPDX-License-Identifier: AGPL-3.0-or-later
// Labels and postcards to those of the Recall List (butLabels_Click and butPostcards_Click in FormRecallList.cs).
import { useQueryClient } from "@tanstack/react-query";
import { wordsFor } from "../../../app/form";
import { type Lists, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { type PostKind, PostPanel } from "../../../app/post/PostPanel";
import { cardSheets, labelSheets } from "../../../app/post/post";
import { type MailLists, type One, piecesFor } from "./mail";
import { readAgain } from "./useMail";
import { useMarks } from "./useMarks";

/** The labels of this list begin a little higher on the sheet than others. */
const top = 63;

export function usePost(isRecall: boolean, isGrouped: boolean, lists: MailLists & Lists<"Defs">) {
  const memory = useQueryClient();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const marks = useMarks(isRecall);
  const List = isRecall ? "Recall" : "Reactivation";
  const status = Number(prefOf(lists.Prefs, `${List}StatusMailed`));
  const statusName = lists.Defs.find((one) => one.DefNum === status)?.ItemName ?? "";
  const whyNot = status
    ? null
    : `You need to set a status first in the ${isRecall ? "Recall" : "Reactivations"} Setup window.`;

  /** `marked`: the recalls, or the patients to win back; `usual`: whom it is for when none are marked. */
  const post = async (kind: PostKind, marked: readonly number[], usual: readonly number[]) => {
    const keys = marked.length > 0 ? marked : usual;
    if (keys.length === 0) {
      tell({ kind: "info", text: "No patients of Mail type." });
      return;
    }
    let rows: readonly One[];
    try {
      rows = await readAgain(isRecall, keys);
    } catch (error) {
      tell({ kind: "danger", text: wordsFor(error) });
      return;
    }
    const { pieces, left } = piecesFor(isRecall, rows, isGrouped, lists);
    const sent = pieces.flatMap((one) => one.rows);
    let isLogged = false;
    await open(
      <PostPanel
        kind={kind}
        pieces={pieces}
        left={left}
        log={`${List}${kind === "labels" ? "Labels" : "Postcards"}`}
        sheetsFor={(free) =>
          kind === "labels"
            ? labelSheets(pieces, free, top)
            : cardSheets(pieces, Number(prefOf(lists.Prefs, `${List}PostcardsPerSheet`)), lists)
        }
        after={{
          question: `Did all the ${kind} finish printing correctly? Then each patient gets the status ${statusName} and a commlog.`,
          yes: "Yes, write it down",
          run: async () => {
            // Once they are there, trying again sets only the status.
            isLogged ||= await marks.log(sent, "Mail", statusName);
            if (!isLogged)
              return "Neither the commlogs nor the status were saved. Try again, so that nobody gets it a second time.";
            const { ok, gone } = await marks.setStatus(sent, status);
            for (const name of ["listRecallList", "listReactivationList", "listRecallReminders"])
              void memory.invalidateQueries({ queryKey: [name] });
            if (!ok) return "The commlogs were made, but the status was not set. Try again.";
            if (gone.length > 0)
              tell({
                kind: "warning",
                text: `No status was set for ${gone.length}, because their recall was deleted meanwhile.`,
              });
            return null;
          },
        }}
        onClose={close}
      />,
      { name: `${kind} ${isRecall} ${keys.join()}` },
    );
  };
  return { post, whyNot };
}
