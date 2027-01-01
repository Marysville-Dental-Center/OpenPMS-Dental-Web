// SPDX-License-Identifier: AGPL-3.0-or-later
// The way of a recording to the server: begin, its pieces, the job that comes of it, or away with it. The operations are beginSpeechRecording,
// putSpeechRecordingPiece, discardSpeechRecording, and createSpeechJob with a recording's number; they come with the server after 1.0.0. Their
// addresses and shapes stand here by hand and nowhere else: as soon as api/types.ts has them, `ask` takes the place of `sendOwn`.
// Until the capabilities list the feature nothing here is called, and nobody is asked for the microphone.
import { sendOwn } from "../../api/client";
import type { Schemas } from "../../api/types";

/** Listed only while dictation is on and the server can keep a recording. */
export const recordingFeature = { path: "/speech/recordings", feature: "TakesRecordings" } as const;

export interface About {
  Kind: Exclude<Schemas["SpeechJobKind"], "Document">;
  PatNum: number;
  AptNum?: number | null;
  /** Who speaks, where that is another person than who is signed in. */
  ProvNum?: number | null;
  /** Of a visit: everybody in the room was asked, and agreed, before anything is sent. */
  EveryoneAgreed?: true;
  /** One's own unfinished one, to go on with it: the same is checked again, and of a visit everybody has to agree again. */
  RecordingNum?: number;
}
export interface SpeechRecording {
  RecordingNum: number;
  Kind: About["Kind"];
  PatNum: number;
  AptNum: number | null;
  /** The longest that it may be. */
  MaxSeconds: number;
  MaxPieceBytes: number;
  /** 7: the pieces 0 to 6 are there. */
  NextPiece: number;
  Seconds: number;
  DateTimeBegun: string;
  /** When it is deleted if no other piece comes. */
  DateTimeExpires: string;
}
/** What becomes of it. */
export interface Ending extends Omit<About, "EveryoneAgreed" | "RecordingNum"> {
  Place: Schemas["SpeechPlace"];
}

const all = "/api/v1/speech/recordings";

export const begin = (about: About, idempotencyKey: string) =>
  sendOwn<SpeechRecording>("POST", all, about, { idempotencyKey });

/**
 * The sound itself: 16 kHz, one channel, 16 bits, the lower byte first, and no header. The same piece may come twice. `isLeaving`: the page goes away;
 * then a browser sends no more than `mostLeaving` bytes.
 */
export const mostLeaving = 60_000;
export const sendPiece = (
  recording: number,
  number: number,
  piece: Int16Array<ArrayBuffer>,
  { signal, isLeaving = false }: { signal?: AbortSignal; isLeaving?: boolean } = {},
) =>
  sendOwn<SpeechRecording>(
    "PUT",
    `${all}/${recording}/Pieces/${number}`,
    new Blob([piece], { type: "application/octet-stream" }),
    {
      idempotencyKey: `${recording}-${number}-${piece.length}`,
      ...(signal && { signal }),
      ...(isLeaving && { keepalive: true as const }),
    },
  );

/** With all its pieces it becomes a job. Asked again it is the same job. */
export const finish = (recording: number, pieces: number, ending: Ending, idempotencyKey: string) =>
  sendOwn<Schemas["SpeechJob"]>(
    "POST",
    "/api/v1/speech/jobs",
    { ...ending, RecordingNum: recording, Pieces: pieces },
    { idempotencyKey },
  );

/** One's own that are neither finished nor thrown away. A server that answers keeps them for a while when a page breaks off; any other deletes them. */
export const unfinished = async () =>
  (await sendOwn<{ Items: SpeechRecording[] }>("GET", all, undefined, { background: true })).Items;

/** Nothing of it is kept. `isLeaving`: the page goes away, and the request has to live longer than it. */
export const discard = (recording: number, isLeaving = false) =>
  sendOwn<void>("DELETE", `${all}/${recording}`, undefined, {
    idempotencyKey: `${recording}-discard`,
    ...(isLeaving && { keepalive: true as const }),
  });

export type Server = {
  begin: typeof begin;
  sendPiece: typeof sendPiece;
  finish: typeof finish;
  discard: typeof discard;
  unfinished: typeof unfinished;
};
export const server: Server = { begin, sendPiece, finish, discard, unfinished };
