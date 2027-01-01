// SPDX-License-Identifier: AGPL-3.0-or-later
// A file on its way into a patient's images: given to the store first, then recorded (docs/pages/image-import.md). After ImageStore.cs, ImportForm.
import { useRef } from "react";
import { currentSession } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { isInDoubt, useSave } from "../../app/saving";
import { listOf } from "./changes/shown";

/** All of it is decided when somebody begins: for whom, and where it goes. */
export interface Incoming {
  file: Blob;
  /** With its ending: "Consent.pdf". */
  name: string;
  patNum: number;
  category: number;
  imageType: Schemas["ImageType"];
  origin?: Schemas["DocumentOrigin"];
}
export type Brought = { ok: true; docNum: number } | { ok: false; error: unknown };

/** As the name ends, with its dot; nothing for one without. */
export const endingOf = (name: string): string => /\.[^.\s\\/]{1,20}$/.exec(name)?.[0] ?? "";

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

type Stored = Operations["uploadDocumentFile"]["Answer"];
interface Trip {
  key: string;
  form: FormData;
  sha: string;
  /** Who began it: nobody goes on with another's. */
  session: ReturnType<typeof currentSession>;
  stored?: Stored;
  /** What was sent to record it, so that the same goes again. */
  record?: Operations["createDocument"]["Body"];
  /** Nobody knows whether it was recorded, so its file stays where it is. */
  isInDoubt?: boolean;
}

async function begin({ file, name, patNum, origin }: Incoming): Promise<Trip> {
  const session = currentSession();
  const key = crypto.randomUUID();
  const sha = hex(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const about = {
    PatNum: patNum,
    Extension: endingOf(name),
    FileKey: key,
    Sha256: sha,
    ...(origin && { Origin: origin }),
  };
  const form = new FormData();
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", file, `file${about.Extension}`);
  return { key, form, sha, session };
}

/**
 * Brings files in, one at a time. The same `incoming` again, after one that failed, goes on where that ended, and with the same key: no file
 * is there twice. `forget` takes back from the store what was given and never recorded; else the API would record it by itself after a day.
 */
export function useBring() {
  const { save: upload } = useSave("uploadDocumentFile");
  const { save: create } = useSave("createDocument");
  const { save: discard } = useSave("discardDocumentFile");
  const trips = useRef(new Map<Incoming, Trip>());

  const bring = async (incoming: Incoming): Promise<Brought> => {
    const { patNum, category, imageType, origin } = incoming;
    const trip = trips.current.get(incoming) ?? (await begin(incoming));
    trips.current.set(incoming, trip);
    if (currentSession() !== trip.session) return { ok: false, error: new Error("Somebody else has signed in.") };
    if (!trip.stored) {
      const stored = await upload({ Body: trip.form });
      if (!stored.ok) return stored;
      trip.stored = stored.data;
    }
    if (currentSession() !== trip.session) return { ok: false, error: new Error("Somebody else has signed in.") };
    trip.record ??= {
      PatNum: patNum,
      DocCategory: category,
      FileName: trip.stored.FileName,
      ImgType: imageType,
      Sha256: trip.sha,
      ...(origin && { Origin: origin }),
    };
    const made = await create({ Body: trip.record }, { screens: [listOf(patNum)] });
    if (!made.ok) {
      trip.isInDoubt = isInDoubt(made.error);
      return made;
    }
    trips.current.delete(incoming);
    return { ok: true, docNum: made.data.DocNum ?? 0 };
  };

  const forget = (incoming: Incoming): void => {
    const trip = trips.current.get(incoming);
    trips.current.delete(incoming);
    // One that was recorded after all the API keeps: it refuses this then.
    if (trip && !trip.isInDoubt && currentSession() === trip.session) void discard({ Body: { FileKey: trip.key } });
  };
  return { bring, forget };
}
