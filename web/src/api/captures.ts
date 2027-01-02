// SPDX-License-Identifier: AGPL-3.0-or-later
// X-rays that a helper keeps until a person has decided about them: requests of the web server's own, `/app/captures` (docs/web-server.md, "The
// helper beside a browser"). They are answered only by a web server that was built with the helper.
import { ApiError, currentSession, send } from "./client";

export interface Capture {
  /** Its key, a random number. */
  Image: string;
  /** The number of the helper that keeps it. */
  Helper: number;
  Computer: string;
  /** The patient of the series. It is theirs only if `IsPatientSure`. */
  PatNum: number | null;
  IsPatientSure: boolean;
  MountNum: number | null;
  MountItemNum: number | null;
  SlotNumber: number | null;
  /** It was taken after the last slot, to lie beside the mount. */
  IsAfterLastSlot?: boolean;
  /** In UTC. */
  DateTaken: string;
  /** False: by the computer's own clock, and nobody knows how far that is off. */
  IsTimeSure: boolean;
  UserNum: number | null;
  ProvNum: number | null;
  ImagingDeviceNum: number | null;
  /** Asked for, one more than that, after the end of the series, or handed over once more, when it may be of the patient before. */
  Came: "Asked" | "Extra" | "Late" | "Again";
  Width: number;
  Height: number;
  Bits: number;
  /** Null: nobody knows whether rows are missing. */
  MissingRows: number | null;
}

export interface Captures {
  /** The oldest first. */
  Captures: readonly Capture[];
  /** The computers whose helper isn't connected. What they keep isn't in the list. */
  Away: readonly { Number: number; Computer: string }[];
}

/** Where `Assign` would put it now. */
export interface CapturePlan {
  To: "Slot" | "Beside" | "Single";
  /** Why not into its slot. `InChart`: an answer was lost, and the image is in this patient's chart already. */
  Why:
    | "InChart"
    | "SlotTaken"
    | "SlotGone"
    | "SlotUnknown"
    | "AfterLastSlot"
    | "OneMore"
    | "MountGone"
    | "MountOfOtherPatient"
    | (string & {})
    | null;
  PatNum: number;
  MountNum: number | null;
  MountItemNum: number | null;
  /** Null: the person chooses one. */
  DocCategory: number | null;
}

/** The three ways out, each with what the person saw or typed. */
export type CaptureWay =
  | {
      way: "Assign";
      given: {
        To: CapturePlan["To"];
        DocCategory?: number;
        AsItIs?: boolean;
        /** Of one that was handed over again, from the page of the series that asked for it: whoever takes it has looked. */
        IsTheirs?: boolean;
      };
    }
  | {
      way: "Reassign";
      given: { PatNum: number; Reason: string; DocCategory: number; ProvNum?: number; AsItIs?: boolean };
    }
  | { way: "Discard"; given: { Reason: string } };

const at = (image: string, what: string) => `/app/captures/${encodeURIComponent(image)}/${what}`;

/** `background`: the page looks by itself whether something has changed. */
export async function readCaptures(options: { signal?: AbortSignal; background?: boolean }): Promise<Captures> {
  return (await send("GET", "/app/captures", undefined, options, undefined)).json();
}

/** The picture as the sensor gave it, no longer than this. The helper sends it anew each time. */
export async function readCapturePicture(
  image: string,
  longest: number,
  options: { signal?: AbortSignal; background?: boolean },
): Promise<Blob> {
  return (await send("GET", at(image, `Small?Longest=${longest}`), undefined, options, undefined)).blob();
}

export async function readCapturePlan(image: string, options: { signal?: AbortSignal }): Promise<CapturePlan> {
  return (await send("GET", at(image, "Plan"), undefined, options, undefined)).json();
}

/**
 * Files it or throws it away. The web server does it to its end, also when nobody waits for the answer. The image's own key stands for the key
 * of a save: it is filed once, however often this is sent. Null: it is gone for good, as was wanted.
 */
export async function decideCapture(
  image: string,
  { way, given }: CaptureWay,
): Promise<{ DocNum: number; PatNum: number; LacksWord: boolean } | null> {
  const answer = await send("POST", at(image, way), given, {}, currentSession()?.CsrfToken);
  return answer.status === 204 ? null : answer.json();
}

/** With the refusal `plan_changed`: where it would go now. */
export const planIn = (error: unknown): CapturePlan | undefined =>
  error instanceof ApiError && error.code === "plan_changed"
    ? (error.problem as { Plan?: CapturePlan }).Plan
    : undefined;

/** With the refusal `filed_elsewhere`: whose chart it is in already. */
export const placeIn = (error: unknown): { PatNum: number; DocNum: number } | undefined =>
  error instanceof ApiError && error.code === "filed_elsewhere"
    ? (error.problem as unknown as { PatNum: number; DocNum: number })
    : undefined;
