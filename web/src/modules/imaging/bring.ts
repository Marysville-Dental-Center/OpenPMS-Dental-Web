// SPDX-License-Identifier: AGPL-3.0-or-later
// A file on its way into a patient's images: given to the store first, then recorded (docs/pages/image-import.md). After ImageStore.cs, ImportForm.
import { useRef } from "react";
import { ApiError, currentSession } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { isInDoubt, mayBeDone, useSave } from "../../app/saving";
import { listOf, viewOf } from "./changes/shown";

/** All of it is decided when somebody begins: for whom, and where it goes. */
export interface Incoming {
  file: Blob;
  /** With its ending: "Consent.pdf". */
  name: string;
  patNum: number;
  category: number;
  imageType: Schemas["ImageType"];
  origin?: Schemas["DocumentOrigin"];
  /** With the origin `TaskAttachment`: the task, which is about this patient. */
  taskNum?: number;
  /** When it was made, with the offset of the practice; else now. */
  date?: string;
  /** In degrees to the right, as a camera notes it in its photos. */
  turn?: number;
  /** An X-ray is printed with the patient's name above it. */
  hasHeading?: boolean;
  description?: string;
  /** An empty slot. The image then belongs to the mount and has its category. */
  slot?: { mountNum: number; mountItemNum: number };
}
/**
 * Whether it is there when no answer came, or a fault of the server. `no answer`: it isn't known whether the file arrived, but nothing is
 * recorded, and trying again is safe with the same `FileKey`. `unknown`: perhaps it is recorded, and nothing of it may go again.
 */
export type Doubt = "no answer" | "unknown";
export type Brought = { ok: true; docNum: number } | { ok: false; error: unknown; doubt?: Doubt | undefined };

export const NO_ANSWER =
  "It isn't known whether the file arrived. It isn't among the images yet, and trying again is safe: it goes in only once.";

/** As the name ends, with its dot; nothing for one without, or with one that the API doesn't take (`Extension` of `uploadDocumentFile`). */
export const endingOf = (name: string): string => /\.[^.\\/:*?"<>|]{0,19}[^.\\/:*?"<>|\s]$/.exec(name)?.[0] ?? "";

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (one) => one.toString(16).padStart(2, "0")).join("");

/** What the page itself has to say about a file, in the form of the API's refusals. */
const fault = (code: string, title: string, detail: string) =>
  new ApiError({ type: "", title, detail, status: 0, code }, null);

const anotherUser = () => fault("another_user", "Somebody else has signed in", "Nothing was sent.");

/** Its SHA-256. A file that somebody has moved or changed since it was chosen can't be read, and neither can one that is too much for the browser. */
export async function shaOf(file: Blob): Promise<string> {
  const bytes = await file.arrayBuffer().catch(() => {
    throw fault(
      "file_unreadable",
      "The browser can't read this file",
      "Was it moved or changed? Then choose it again.",
    );
  });
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}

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

async function begin({ file, name, patNum, origin, taskNum }: Incoming): Promise<Trip> {
  const session = currentSession();
  const key = crypto.randomUUID();
  const sha = await shaOf(file);
  const about = {
    PatNum: patNum,
    Extension: endingOf(name),
    FileKey: key,
    Sha256: sha,
    ...(origin && { Origin: origin }),
    ...(taskNum && { TaskNum: taskNum }),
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
  const { save: upload } = useSave("uploadDocumentFile", { hasOwnRule: true });
  const { save: create } = useSave("createDocument", { hasOwnRule: true });
  const { save: discard } = useSave("discardDocumentFile", { hasOwnRule: true });
  const trips = useRef(new Map<Incoming, Trip>());

  const bring = async (incoming: Incoming): Promise<Brought> => {
    const { patNum, category, imageType, origin, taskNum, date, turn, hasHeading, description, slot } = incoming;
    let trip = trips.current.get(incoming);
    try {
      trip ??= await begin(incoming);
    } catch (error) {
      return { ok: false, error };
    }
    trips.current.set(incoming, trip);
    if (currentSession() !== trip.session) return { ok: false, error: anotherUser() };
    if (!trip.stored) {
      const stored = await upload({ Body: trip.form });
      if (!stored.ok) return { ...stored, doubt: isInDoubt(stored.error) ? "no answer" : undefined };
      trip.stored = stored.data;
    }
    if (currentSession() !== trip.session) return { ok: false, error: anotherUser() };
    trip.record ??= {
      PatNum: patNum,
      DocCategory: category,
      FileName: trip.stored.FileName,
      ImgType: imageType,
      Sha256: trip.sha,
      ...(origin && { Origin: origin }),
      ...(taskNum && { TaskNum: taskNum }),
      ...(date && { DateCreated: date }),
      ...(turn && { DegreesRotated: turn }),
      ...(hasHeading && { PrintHeading: true }),
      ...(description && { Description: description }),
      ...(slot && { MountItemNum: slot.mountItemNum }),
    };
    const shown = slot ? viewOf({ patNum, mountNum: slot.mountNum }) : listOf(patNum);
    const made = await create({ Body: trip.record }, { screens: [shown] });
    if (!made.ok) {
      // Also after a fault of the server while it was at it.
      trip.isInDoubt = mayBeDone(made.error);
      return { ...made, doubt: trip.isInDoubt ? "unknown" : undefined };
    }
    // It is there only with its number.
    if (!made.data.DocNum) {
      trip.isInDoubt = true;
      return { ok: false, error: fault("save_in_doubt", "No number came back", ""), doubt: "unknown" };
    }
    trips.current.delete(incoming);
    return { ok: true, docNum: made.data.DocNum };
  };

  const forget = (incoming: Incoming): void => {
    const trip = trips.current.get(incoming);
    trips.current.delete(incoming);
    // One that was recorded after all the API keeps: it refuses this then.
    if (trip && !trip.isInDoubt && currentSession() === trip.session) void discard({ Body: { FileKey: trip.key } });
  };
  return { bring, forget };
}
