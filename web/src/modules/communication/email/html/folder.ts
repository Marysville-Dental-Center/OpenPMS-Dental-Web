// SPDX-License-Identifier: AGPL-3.0-or-later
// The pictures in the practice's own e-mails: a folder of the practice (`EmailImages`), whose files a text names.
import { useRef } from "react";
import { ApiError, ask } from "../../../../api/client";
import type { Operations } from "../../../../api/types";
import { kindOf, sha256Of } from "../images";

export interface Folder {
  /** The picture as a file to show. Null: none has that name, or it is no picture that shows. */
  read: (name: string) => Promise<Blob | null>;
  /** Throws when the server can't tell. */
  has: (name: string) => Promise<boolean>;
}

/** Each picture is fetched once for as long as the message is open. */
export function useFolder(): Folder {
  const folder = useRef<Folder | null>(null);
  folder.current ??= openFolder();
  return folder.current;
}

function openFolder(): Folder {
  const kept = new Map<string, Promise<Blob | null>>();
  const fetched = (Name: string): Promise<Blob | null> => {
    const before = kept.get(Name);
    if (before) return before;
    const now = ask("getPracticeFile", { Query: { Folder: "EmailImages", Name } }).then(
      ({ data }) => data,
      (error: unknown) => {
        kept.delete(Name);
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      },
    );
    kept.set(Name, now);
    return now;
  };
  return {
    has: async (name) => (await fetched(name)) !== null,
    read: async (name) => {
      const file = await fetched(name);
      const kind = file && (await kindOf(file));
      return file && kind && kind !== "pdf" ? new Blob([file], { type: kind }) : null;
    },
  };
}

/** A picture from this computer, as `uploadPracticeFile` takes it. */
export async function pictureForm(file: File, Name: string): Promise<Operations["uploadPracticeFile"]["Body"]> {
  const form = new FormData();
  const about = { Folder: "EmailImages", Name, Sha256: await sha256Of(file) };
  form.append("About", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", file);
  return form;
}
