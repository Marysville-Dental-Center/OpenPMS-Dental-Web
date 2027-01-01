// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from "react";
import { ApiError, api, currentSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import type { MenuEntry } from "../../ui/Menu";
import { fileKindOf } from "./answers";
import { dayOf } from "./categories";

/** Gives somebody the file as it is stored. It leaves the program by this, so it stands in the log before anything is given out. */
export function useDownload(view: Schemas["DocumentView"] | undefined): MenuEntry | null {
  const { missing } = useRights();
  const { save: enter } = useSave("logAuditLines");
  const tell = useTell();
  const [isBusy, setBusy] = useState(false);
  if (!view) return null;
  const { Document: document, Place } = view;
  const kind = fileKindOf(document);
  if (kind === "none" || view.IsNoteFile) return null;

  const download = async () => {
    const { DocNum = 0, FileName = "" } = document;
    const began = currentSession();
    const entered = await enter({
      Body: { Lines: [{ Kind: "ImageExported", DocNum, ...(Place && { MountNum: Place.MountNum }) }] },
    });
    if (!entered.ok) {
      if (entered.error instanceof ApiError && entered.error.status === 403) throw entered.error;
      // Whether the line stands there or not, nothing has left. A second try may enter it again.
      return tell({
        kind: "danger",
        text: "The file wasn't downloaded, as the download couldn't be entered in the log. Try again.",
      });
    }
    const file = await api("getDocumentFile", { Path: { DocNum }, Query: { Attachment: true } });
    // Not for somebody else, who may have signed in meanwhile.
    if (currentSession() !== began) return;
    give(file, FileName);
    if (kind === "picture")
      tell({
        kind: "done",
        text: "Downloaded as it is stored: without the brightness, turning, crop and drawings of its record.",
      });
  };
  const press = () => {
    setBusy(true);
    download()
      .catch((error: unknown) => {
        const { title, text } = troubleOf(error);
        tell({ kind: "danger", text: `The file wasn't downloaded. ${[title, text].filter(Boolean).join(": ")}` });
      })
      .finally(() => setBusy(false));
  };
  const needed = missing("ImageExport", { day: dayOf(document) || undefined });
  return {
    text: "Download",
    onSelect: press,
    ...needed,
    ...(isBusy && !needed.needs && !needed.why && { why: "It is on its way." }),
  };
}

export function give(file: Blob, name: string) {
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
  // The browser reads it a moment later.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
