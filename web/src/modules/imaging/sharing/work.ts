// SPDX-License-Identifier: AGPL-3.0-or-later
// What somebody does to a before and after before it is saved, with the way back. Nothing here touches the two images.
import { aspectOf, type Cut, cropped, flipped, pushed, type Size, shaped, turned, unfilled, zoomed } from "./frame";
import type { Comparison, ComparisonSave, Frame, Frames, Side } from "./server";

/** What can be changed. */
export interface Draft {
  Title: string;
  Caption: string;
  ShowsDates: boolean;
  StartAt: number;
  AspectRatio: number;
  Before: Side;
  After: Side;
  LinedUpBy: Comparison["LinedUpBy"];
}
/** Which of the two a move is for; `both`: they stay as they lie on each other, and move together under the frame. */
export type Target = "Before" | "After" | "both";

export const draftOf = (one: Comparison): Draft => ({
  Title: one.Title,
  Caption: one.Caption ?? "",
  ShowsDates: one.ShowsDates,
  StartAt: one.StartAt,
  AspectRatio: one.AspectRatio,
  Before: one.Before,
  After: one.After,
  LinedUpBy: one.LinedUpBy,
});

const sizeOf = ({ PixelWidth, PixelHeight }: Side): Size => ({ width: PixelWidth, height: PixelHeight });
const measured = (side: Side, aspect: number): Side => ({ ...side, Unfilled: unfilled(side, sizeOf(side), aspect) });

/** Both are measured anew, as every change can leave an edge empty. */
function laid(draft: Draft, change: Partial<Pick<Draft, "Before" | "After" | "AspectRatio">>): Draft {
  const next = { ...draft, ...change, LinedUpBy: "Person" as const };
  return {
    ...next,
    Before: measured(next.Before, next.AspectRatio),
    After: measured(next.After, next.AspectRatio),
  };
}

/** Does the same to one picture, or to both. */
function toTarget(draft: Draft, target: Target, does: (side: Side) => Frame): Draft {
  const change = (name: "Before" | "After") => ({ ...draft[name], ...does(draft[name]) });
  return laid(draft, {
    ...(target !== "After" && { Before: change("Before") }),
    ...(target !== "Before" && { After: change("After") }),
  });
}

/** By so much, in parts of the frame's width. */
export const move = (draft: Draft, target: Target, u: number, v: number): Draft =>
  toTarget(draft, target, (side) => pushed(side, sizeOf(side), { u, v }));
export const zoom = (draft: Draft, target: Target, factor: number, at?: { u: number; v: number }): Draft =>
  toTarget(draft, target, (side) => zoomed(side, sizeOf(side), factor, at));
export const turn = (draft: Draft, target: Target, degrees: number): Draft =>
  toTarget(draft, target, (side) => turned(side, degrees));
export const flip = (draft: Draft, target: Target): Draft => toTarget(draft, target, flipped);

export function crop(draft: Draft, cut: Cut): Draft {
  const next = (side: Side) => ({ ...side, ...cropped(side, sizeOf(side), cut) });
  return laid(draft, { AspectRatio: aspectOf(cut), Before: next(draft.Before), After: next(draft.After) });
}
export const shape = (draft: Draft, aspect: number): Draft => crop(draft, shaped(draft.AspectRatio, aspect));

/** Which is the before: the labels stay where they are, and so does the frame. */
export const swap = (draft: Draft): Draft => ({
  ...draft,
  Before: { ...draft.After, Label: draft.Before.Label },
  After: { ...draft.Before, Label: draft.After.Label },
  StartAt: 100 - draft.StartAt,
});

const frameOf = ({ X, Y, Width, Degrees, IsFlipped }: Frame): Frame => ({ X, Y, Width, Degrees, IsFlipped });

/** As the server had it: `Proposed` of one that a person has changed, of any other what came. */
export const reset = (draft: Draft, one: Comparison): Draft => framed(draft, one, one.Proposed ?? one);

/** Frames of the server's, each on its own picture, whichever of the two is the before by now. */
export function framed(draft: Draft, one: Comparison, from: Frames): Draft {
  const back = (side: Side): Side => ({
    ...side,
    ...frameOf(one.Before.DocNum === side.DocNum ? from.Before : from.After),
  });
  return {
    ...laid(draft, { AspectRatio: from.AspectRatio, Before: back(draft.Before), After: back(draft.After) }),
    LinedUpBy: "Server",
  };
}

/** All of it as it is to be, and the version it was read with. */
export function saveOf(one: Comparison, draft: Draft): ComparisonSave {
  const side = (from: Side) => ({ DocNum: from.DocNum, Label: from.Label, Frame: frameOf(from) });
  return {
    ...(one.ComparisonNum !== null && { ComparisonNum: one.ComparisonNum }),
    ...(one.Version && { Version: one.Version }),
    Title: draft.Title.trim() || one.Title,
    Caption: draft.Caption.trim() || null,
    ShowsDates: draft.ShowsDates,
    StartAt: draft.StartAt,
    AspectRatio: draft.AspectRatio,
    Before: side(draft.Before),
    After: side(draft.After),
    LinedUpBy: draft.LinedUpBy,
  };
}

// ---- The way back ------------------------------------------------------------------------------------------------------------------------

export interface Work {
  now: Draft;
  before: readonly Draft[];
  after: readonly Draft[];
  /** What was done last: many small steps of one kind, as with an arrow key held down, are one step back. */
  last: string | null;
}
export type Act =
  | {
      does: (draft: Draft) => Draft;
      /** Steps with the same name that follow each other are one. */
      as?: string;
    }
  | "undo"
  | "redo"
  /** The next step is one of its own, whatever its name: the mouse was let go. */
  | "rest";

const most = 200;
export const begin = (now: Draft): Work => ({ now, before: [], after: [], last: null });

export function step(work: Work, act: Act): Work {
  if (act === "rest") return { ...work, last: null };
  if (act === "undo") {
    const back = work.before.at(-1);
    return back ? { now: back, before: work.before.slice(0, -1), after: [work.now, ...work.after], last: null } : work;
  }
  if (act === "redo") {
    const [next, ...after] = work.after;
    return next ? { now: next, before: [...work.before, work.now], after, last: null } : work;
  }
  const isSame = act.as !== undefined && act.as === work.last;
  return {
    now: act.does(work.now),
    before: isSame ? work.before : [...work.before, work.now].slice(-most),
    after: [],
    last: act.as ?? null,
  };
}
