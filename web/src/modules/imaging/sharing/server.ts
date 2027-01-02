// SPDX-License-Identifier: AGPL-3.0-or-later
// Sharing images with the patient, and before and afters: `saveImageShares`, and what `getImagesModule` and `getDocumentFile` have for it. They come
// with a later version of the server, which lists the feature. Until the specification has them their shapes stand here by hand and nowhere else;
// then `useSave` and `useApi` take their place as they are. Without the feature nothing here is asked for.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { type Answer, ask, sendOwn } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { readAgain, useApi } from "../../../app/data";
import { type Held, useHolding } from "../../../app/doubt";
import { useOwnPanel } from "../../../app/panel";
import { hasFeature } from "../../../app/picking/server";
import { isForThisTry, mayBeDone, SaveKeys, textOf } from "../../../app/saving";

// ---- Its shapes -----------------------------------------------------------------------------------------------------------------------

/** Where the frame lies on a picture, in parts of it (frame.ts). */
export interface Frame {
  X: number;
  Y: number;
  Width: number;
  Degrees: number;
  IsFlipped: boolean;
}
export interface Side extends Frame {
  DocNum: number;
  Label: string;
  DateCreated: string | null;
  PixelWidth: number;
  PixelHeight: number;
  /** The part of the frame that stays black. */
  Unfilled: number;
}
/** Made by the server and sure, made by the server and not sure, made or changed by a person. */
export type State = "Ready" | "ToLookAt" | "Made";
export type Reason =
  "few_parts" | "two_ways" | "little_in_common" | "another_angle" | "other_picture" | "one_jaw" | "image_changed";
export interface Frames {
  AspectRatio: number;
  Before: Frame;
  After: Frame;
}
export interface Comparison {
  /** Null for one that was only worked out. */
  ComparisonNum: number | null;
  Version?: string;
  PatNum: number;
  State: State;
  /** The same for several views of the same two days. */
  SetNum?: number;
  ProcNums: number[];
  /** For the patient. */
  Title: string;
  /** For staff: "Front". */
  View?: string | null;
  Caption?: string | null;
  ShowsDates: boolean;
  /** In percent from the left. */
  StartAt: number;
  AspectRatio: number;
  Before: Side;
  After: Side;
  LinedUpBy: "Server" | "Points" | "Person";
  IsSure: boolean;
  /** Where they lie right; left out when nothing does for sure. */
  Fits?: "All" | "Upper" | "Lower";
  Agreeing: number;
  Compared: number;
  Reason?: Reason;
  /** What the server had, of one that a person has changed. */
  Proposed?: Frames;
  /** A second, closer frame as an offer: where the two differ most, which is no finding. Left out when there is none. */
  Closer?: Frames;
}
export interface Share {
  ShareNum: number;
  PatNum: number;
  DocNum?: number;
  MountNum?: number;
  ComparisonNum?: number;
  Caption: string | null;
  DateTimeShared: string;
  UserNumShared: number;
  HasChanged?: boolean;
  /** Null while the patient sees it. */
  DateTimeEnded: string | null;
  EndReason?: "Stopped" | "ImageDeleted" | "ImageMoved" | "ImageUnmounted" | "ComparisonDeleted";
  Looks: number;
  DateTimeFirstLook?: string | null;
  DateTimeLastLook?: string | null;
  LookedPatNums?: number[];
  Notice?: "None" | "Waiting" | "Sent" | "NotSent";
}
/** Who sees in the portal what is shared with the patient. */
export interface Reader {
  PatNum: number;
  CanSignIn: boolean;
  NoticeBy: "Email" | "Text" | null;
  NoNotice?: "JobOff" | "OptedOut" | "NoAddress";
}
export interface Shares {
  Shares: Share[];
  Comparisons: Comparison[];
  PortalReaders: Reader[];
  /** Nothing can be shared at this practice: the way it keeps its images leaves no place for the patient's copies. */
  CannotShare?: "ImagesInDatabase" | "StoreNotSetUp";
}
export interface ComparisonSave {
  ComparisonNum?: number;
  Version?: string;
  Title?: string;
  Caption?: string | null;
  ShowsDates?: boolean;
  StartAt?: number;
  AspectRatio?: number;
  Before: { DocNum: number; Label?: string; Frame?: Frame };
  After: { DocNum: number; Label?: string; Frame?: Frame };
  LinedUpBy?: Comparison["LinedUpBy"];
}
export type Item =
  | { Do: "Share"; ComparisonNum: number; Version?: string; Caption?: string | null }
  | { Do: "Share"; Comparison: ComparisonSave; Caption?: string | null }
  | { Do: "Share"; DocNum: number; Caption?: string | null; SourceVersion?: string }
  | { Do: "Share"; MountNum: number; Caption?: string | null; SourceVersion?: string }
  | { Do: "Redraw"; ShareNum: number; SourceVersion?: string }
  | { Do: "ChangeCaption"; ShareNum: number; Caption: string | null }
  | { Do: "Stop"; ShareNum: number }
  | { Do: "SaveComparison"; Comparison: ComparisonSave }
  | { Do: "DeleteComparison" | "PutAway"; ComparisonNum: number; Version?: string };

// ---- What is read ----------------------------------------------------------------------------------------------------------------------

const feature = ["/imageshares", "ImageShares"] as const;
/** Whether the server can; undefined until that is known. */
export function useCanShare(): boolean | undefined {
  const { data, isError } = useApi("getCapabilities", {});
  if (data?.data.Parts) return hasFeature(data.data.Parts, ...feature);
  return data || isError ? false : undefined;
}

type Asked = NonNullable<Parameters<typeof ask<"getImagesModule">>[1]>;
const asked = (patNum: number, query: Record<string, unknown>) =>
  ({ Path: { PatNum: patNum }, Query: query }) as unknown as Asked;
const sharesOf = (patNum: number) => asked(patNum, { Parts: ["Shares"] });

/** What is shared with a patient, and their before and afters. Nothing while the server can't, or hasn't answered. */
export function useShares(patNum: number, isOn: boolean, isOpening = false) {
  const answer = useApi("getImagesModule", sharesOf(patNum), {
    isOn,
    // Mostly the page's own read has opened the patient already. Who comes by a link to a before and after opens the patient with this one.
    ...(isOpening ? { opens: patNum } : { isReread: true }),
    old: {
      types: ["imageshare.*", "imagecomparison.*", "document.*", "mount.*", "patient.*", "system.screens_changed"],
      PatNum: patNum,
    },
  });
  const data = answer.data?.data as (Schemas["ImagesModule"] & Partial<Shares>) | undefined;
  // Never another patient's, whatever comes.
  const isOwn = data !== undefined && data.PatNum === patNum;
  return {
    ...answer,
    shares: isOwn
      ? {
          Shares: data.Shares ?? [],
          Comparisons: data.Comparisons ?? [],
          PortalReaders: data.PortalReaders ?? [],
          ...(data.CannotShare && { CannotShare: data.CannotShare }),
        }
      : undefined,
  };
}

/** One before and after with what the server proposed; or what two images would make; or the two lined up by what a person marked. */
export async function readComparison(
  patNum: number,
  of: { ComparisonNum: number } | { CompareDocNums: readonly [number, number]; ComparePoints?: readonly number[] },
  signal?: AbortSignal,
): Promise<Comparison | null> {
  const { data } = await ask("getImagesModule", asked(patNum, { Parts: ["Comparison"], ...of }), {
    background: true,
    ...(signal && { signal }),
  });
  const made = (data as Schemas["ImagesModule"] & { Comparison?: Comparison | null }).Comparison ?? null;
  if (made && made.PatNum !== patNum) throw new Error("The answer is another patient's.");
  return made;
}

/** An image as one side of a before and after, drawn by the server: what lies in the frame, or the whole of it. */
export async function loadSide(
  docNum: number,
  { frame, aspect, longest }: { frame?: Frame; aspect?: number; longest: number },
  signal: AbortSignal,
): Promise<Blob> {
  const Frame = frame && [aspect, frame.X, frame.Y, frame.Width, frame.Degrees, frame.IsFlipped ? 1 : 0];
  const Query = { Drawn: "Comparison", Longest: longest, ...(Frame && { Frame }) };
  const inputs = { Path: { DocNum: docNum }, Query } as unknown as { Path: { DocNum: number } };
  return (await ask("getDocumentFile", inputs, { signal, background: true })).data;
}

/** An image or a whole mount as the patient gets it, and the version that `Share` is to be held against. */
export async function loadForPatient(
  { DocNum, MountNum }: { DocNum?: number | undefined; MountNum?: number | undefined },
  signal: AbortSignal,
): Promise<{ picture: Blob; version: string | null }> {
  const Query = { Drawn: "Patient", Longest: 1280 };
  const how = { signal, background: true };
  const { data, etag } =
    MountNum === undefined
      ? await ask("getDocumentFile", { Path: { DocNum }, Query } as unknown as { Path: { DocNum: number } }, how)
      : await ask("getMountThumbnail", { Path: { MountNum }, Query } as unknown as { Path: { MountNum: number } }, how);
  return { picture: data, version: etag };
}

// ---- What is saved ---------------------------------------------------------------------------------------------------------------------

export interface SharesSaved {
  Shares: Share[];
  Comparisons: Comparison[];
}
export type Saved = { ok: true; data: SharesSaved } | { ok: false; error: unknown };

/** What was there, with what a save has answered in its place. */
export function joined(was: Shares, { Shares: now, Comparisons: made }: SharesSaved, items: readonly Item[]): Shares {
  const isNow = new Set(now.map((one) => one.ShareNum));
  const isMade = new Set(made.map((one) => one.ComparisonNum));
  const gone = new Set(
    items.flatMap((one) => (one.Do === "DeleteComparison" || one.Do === "PutAway" ? [one.ComparisonNum] : [])),
  );
  return {
    ...was,
    Shares: [...now, ...was.Shares.filter((one) => !isNow.has(one.ShareNum))],
    // In their places, so that nothing jumps under the mouse.
    Comparisons: [
      ...made.filter((one) => !was.Comparisons.some((old) => old.ComparisonNum === one.ComparisonNum)),
      ...was.Comparisons.map((old) =>
        isMade.has(old.ComparisonNum)
          ? (made.find((one) => one.ComparisonNum === old.ComparisonNum) as Comparison)
          : old,
      ),
    ].filter((one) => one.ComparisonNum === null || !gone.has(one.ComparisonNum)),
  };
}

function take(memory: QueryClient, patNum: number, saved: SharesSaved, items: readonly Item[]): void {
  const key = ["getImagesModule", sharesOf(patNum)];
  memory.setQueryData<Answer<Omit<Schemas["ImagesModule"], keyof Shares> & Shares>>(
    key,
    (old) => old && { ...old, etag: null, data: { ...old.data, ...joined(old.data, saved, items) } },
  );
  readAgain(memory, key);
}

/**
 * The one save for all of it, by the rules of `useSave`: all items or none; a second click is no second save; and when no answer comes, the page is
 * closed under the question and the very same goes once more with its key.
 */
export function useSaveShares(patNum: number): {
  save: (items: readonly Item[], notify?: boolean) => Promise<Saved>;
  isSaving: boolean;
} {
  const memory = useQueryClient();
  const hold = useHolding();
  const panel = useOwnPanel();
  const keys = useRef(new SaveKeys());
  const running = useRef<Promise<Saved> | null>(null);
  const [isSaving, setSaving] = useState(false);

  const send = useCallback(
    async (Items: readonly Item[], Notify: boolean): Promise<Saved> => {
      const body = { PatNum: patNum, Items, Notify };
      const all = textOf(body);
      let waits: Held | null = null;
      try {
        for (;;) {
          try {
            const options = { idempotencyKey: keys.current.for(all) };
            const data = await sendOwn<SharesSaved>("POST", "/api/v1/imageshares/Save", body, options);
            keys.current.settled(all);
            take(memory, patNum, data, Items);
            return { ok: true, data };
          } catch (error) {
            keys.current.failed(all, error);
            if (!hold || !(mayBeDone(error) || (waits && isForThisTry(error)))) return { ok: false, error };
            waits ??= hold({ record: "it", done: "saved", again: "Save again" }, panel);
            if (!(await waits.wait(error))) return { ok: false, error };
          }
        }
      } finally {
        waits?.end();
      }
    },
    [memory, patNum, hold, panel],
  );
  const save = useCallback(
    (items: readonly Item[], notify = true) => {
      if (running.current) return running.current;
      setSaving(true);
      const answer = send(items, notify).finally(() => {
        running.current = null;
        setSaving(false);
      });
      running.current = answer;
      return answer;
    },
    [send],
  );
  return { save, isSaving };
}
