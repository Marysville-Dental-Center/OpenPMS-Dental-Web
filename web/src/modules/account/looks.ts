// SPDX-License-Identifier: AGPL-3.0-or-later
// How what the rules say looks: a meaning gets a color of tokens.css here and nowhere else. The practice's own colors show as a strip.
import { token } from "../../ui/colors";
import type { Look } from "../../ui/grid/arrange";

/** What is due, and a plan at the wrong patient. */
export const due = (): Look => ({ ink: token("--danger"), isBold: true });

export function planLook({ isClosed, isOvercharged }: { isClosed: boolean; isOvercharged: boolean }): Look | undefined {
  if (!isClosed && !isOvercharged) return undefined;
  return {
    ...(isClosed && { ink: token("--text-secondary") }),
    ...(isOvercharged && { ground: token("--warning-subtle") }),
  };
}

/** The heading of a group within a list. */
export const heading = (): Look => ({ ground: token("--surface-subtle"), isBold: true });
