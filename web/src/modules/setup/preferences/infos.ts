// SPDX-License-Identifier: AGPL-3.0-or-later
// What is said about a setting. The texts come after the page, as it can be used without them.
import { type Later, useLater } from "../later";

export type Infos = Readonly<Record<string, readonly string[]>>;

// Without them only the buttons are missing.
const later: Later<Infos> = { load: () => import("./infos.data").then(({ infos }) => infos), now: {} };
export const useInfos = (isOn = true): Infos => useLater(later, isOn);

/** The first paragraph about a setting with one of these words, when they don't stand in its name. */
export const saidWith = (info: readonly string[] | undefined, sought: readonly string[]): string | undefined =>
  info?.find((one) => sought.some((word) => one.toLowerCase().includes(word)));
