// SPDX-License-Identifier: AGPL-3.0-or-later
// Which before and afters belong together, which of them the patient sees, and the words about it.
import type { Comparison, Reader, Reason, Share, Shares } from "./server";

/** Several views of the same two days, or one alone. */
export interface Together {
  key: string;
  all: Comparison[];
}

/** In the order of the server, the newest first. */
export function together(comparisons: readonly Comparison[]): Together[] {
  const sets = new Map<string, Together>();
  for (const one of comparisons) {
    const key = one.SetNum === undefined ? `one ${one.ComparisonNum}` : `set ${one.SetNum}`;
    const set = sets.get(key) ?? { key, all: [] };
    set.all.push(one);
    sets.set(key, set);
  }
  return [...sets.values()];
}

/** The sharing that the patient sees now. */
export const liveOf = (shares: readonly Share[], comparison: Comparison): Share | undefined =>
  shares.find(
    (one) =>
      one.DateTimeEnded === null && one.ComparisonNum !== undefined && one.ComparisonNum === comparison.ComparisonNum,
  );

export interface Standing {
  /** Nobody has to do anything to them but decide. */
  ready: Together[];
  /** The server's best try. They never count as ready and are never shared along with others. */
  toLookAt: Comparison[];
  shared: Together[];
}
export function standingOf({ Shares: shares, Comparisons: comparisons }: Shares): Standing {
  const isShared = (one: Comparison) => liveOf(shares, one) !== undefined;
  const isSure = (one: Comparison) => one.State !== "ToLookAt";
  const ready = together(comparisons.filter((one) => isSure(one) && !isShared(one)));
  return {
    ready,
    toLookAt: comparisons.filter((one) => !isSure(one) && !isShared(one)),
    // Of a set of which only some are shared there are two parts.
    shared: together(comparisons.filter(isShared)).map((one) =>
      ready.some(({ key }) => key === one.key) ? { ...one, key: `${one.key}, shared` } : one,
    ),
  };
}

/** Why it isn't sure, for the person who looks. */
export const reasons: Record<Reason, string> = {
  few_parts: "There is little in the pictures to go by.",
  two_ways: "They fit in two ways, one of them mirrored.",
  little_in_common: "The pictures have little in common.",
  another_angle: "One was taken from another angle.",
  other_picture: "The records say that they show different places.",
  one_jaw: "Only the upper or the lower teeth lie right on each other.",
  image_changed: "One of the two images was changed since. Look at it and save it again.",
};

/** What staff choose among: "Front", or a number where nobody has named the view. */
export const viewOf = (one: Comparison, at: number): string => one.View?.trim() || `View ${at + 1}`;

export interface Person {
  PatNum: number;
  name: string;
}
const listed = (names: readonly string[]): string =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/** Whose portal it goes to, by name: the thing one should read before pressing Share. */
export function whoSees(readers: readonly Reader[], people: readonly Person[], patNum: number): string {
  const nameOf = (one: number) => people.find(({ PatNum }) => PatNum === one)?.name ?? `patient #${one}`;
  const able = readers.filter((one) => one.CanSignIn).map((one) => nameOf(one.PatNum));
  if (able.length === 0)
    return "Nobody can sign in to the patient portal yet: there is no e-mail address in the chart.";
  const isOnlyPatient = readers.every((one) => one.PatNum === patNum || !one.CanSignIn);
  return `${listed(able)} will see ${isOnlyPatient ? "this" : `this picture of ${nameOf(patNum)}`} in the patient portal.${isOnlyPatient ? " Nobody else in the family." : ""}`;
}

/** How they are told of something new: the words of the tick box, or why there is none. */
export function noticeOf(readers: readonly Reader[]): { by: string } | { why: string } | null {
  const ways = new Set(readers.flatMap((one) => (one.NoticeBy ? [one.NoticeBy] : [])));
  if (ways.size > 0) return { by: ways.size > 1 ? "by e-mail and text" : ways.has("Email") ? "by e-mail" : "by text" };
  if (readers.some((one) => one.NoNotice === "OptedOut")) return { why: "The patient doesn't want messages about it." };
  // Without an address nobody can sign in, and that is said already. The practice hasn't turned the messages on: nothing to say here.
  return null;
}
