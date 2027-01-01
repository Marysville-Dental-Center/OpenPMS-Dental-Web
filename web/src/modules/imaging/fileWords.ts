// SPDX-License-Identifier: AGPL-3.0-or-later
// What is said of files that go among a patient's images, wherever that is done.
import { troubleOf } from "../../app/problems";
import { NO_ANSWER } from "./bring";
import type { Checked } from "./incoming";
import { type FileState, filesWords, isOnWay, isToRetry } from "./useImport";

const words: Record<FileState["is"], readonly [string, "plain" | "accent" | "good" | "danger"] | null> = {
  here: null,
  waiting: ["Waiting", "plain"],
  going: ["On its way", "accent"],
  there: ["There", "good"],
  failed: ["Failed", "danger"],
  taken: ["Taken back", "plain"],
};

/** How far one is, and what is the matter with it. */
export function wordsOf({ fault }: Checked, state: FileState) {
  const doubt = state.is === "failed" ? state.doubt : undefined;
  const trouble = state.is === "failed" && !doubt ? troubleOf(state.error) : null;
  const status = fault
    ? (["Can't go", "danger"] as const)
    : doubt
      ? (["Not known", "danger"] as const)
      : words[state.is];
  const why =
    fault ??
    (doubt === "unknown"
      ? "Nobody knows whether it is there. Look in the list before you import it again."
      : doubt
        ? NO_ANSWER
        : trouble
          ? [trouble.title, trouble.text].filter(Boolean).join(". ")
          : state.is === "there"
            ? state.wrong
            : undefined);
  return { status, why };
}

/** Asked of who leaves while some aren't there yet; null when nothing is left to do. */
export function stopQuestion(states: readonly FileState[]) {
  const left = states.filter((one) => isOnWay(one) || isToRetry(one)).length;
  if (left === 0) return null;
  const text = [
    `${filesWords(left)} ${left === 1 ? "isn't" : "aren't"} there yet.`,
    states.some((one) => one.is === "going") && "The one that is on its way still comes to its end.",
    states.some((one) => one.is === "there") && "What is there stays.",
    "Nothing else is sent, and nothing is kept here.",
  ];
  return {
    title: "Stop importing?",
    text: text.filter(Boolean).join(" "),
    yes: "Stop importing",
    no: "Stay",
  };
}
