// SPDX-License-Identifier: AGPL-3.0-or-later
// A document of an interface whose note still holds the file. Whoever chooses it first has a file made of it, as in the Windows app
// (ControlImageDisplay.cs, DownloadDocumentNoteFile). One whose note has only an address the Windows app fetches, when that is on the practice's
// own server (NoteFileAddress.cs): this page may ask no other server for anything.
import { useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { namedBeside } from "../../app/recordNames";
import { useSave } from "../../app/saving";
import { Empty, Failed, Loading } from "../../ui/States";
import { listOf, viewOf } from "./changes/shown";
import { useLoaded } from "./useLoaded";

/** With a `key` for each document. */
export function NoteFile({ view }: { view: Schemas["DocumentView"] }) {
  const { DocNum: docNum = 0, PatNum } = view.Document;
  const own = viewOf({ patNum: PatNum ?? 0, docNum });
  const memory = useQueryClient();
  const { save } = useSave("convertDocumentNote");
  const made = useLoaded(async () => {
    const answer = await save({ Path: { DocNum: docNum } }, { screens: [own, listOf(PatNum ?? 0)] });
    if (answer.ok) return;
    // Somebody else may have made it meanwhile, and then the record says so.
    void memory.invalidateQueries({ queryKey: [own.name, own.inputs], exact: true });
    throw answer.error;
  }, "");

  if (made.is !== "failed") return <Loading>Making a file of its note</Loading>;
  const code = made.error instanceof ApiError ? made.error.code : "";
  if (code === "note_unreadable")
    return (
      <Empty title="No file can be made of this document's note">
        <p>
          {made.error instanceof ApiError && namedBeside(made.error.problem, made.error.problem.detail)} The document
          stays as it is.
        </p>
      </Empty>
    );
  if (code === "no_note_file" || code === "invalid_request")
    return (
      <Empty title="The file of this document isn't here yet">
        <p>
          Its note has only the address where the file lies. If that is on the practice's own server, choose the
          document once in the Windows app, which fetches the file. Otherwise get the file from there, and import it
          here.
        </p>
      </Empty>
    );
  const { title, text, request } = troubleOf(made.error);
  return (
    <Failed title="Its file can't be made right now" request={request} onRetry={made.again}>
      <p>{[title, text].filter(Boolean).join(". ")}</p>
    </Failed>
  );
}
