// SPDX-License-Identifier: AGPL-3.0-or-later
// What the person finds again at the next sign-in, here and in the Windows app: which categories are open, and how wide the list is. After
// ImageSelector.xaml.cs, SaveExpandedPref and SaveExpandedPrefAll, and ControlImages.cs, panelSplitter_MouseUp.
import { ask, currentSession } from "../../api/client";
import type { Operations } from "../../api/types";

type Setting = Operations["setUserOdPrefs"]["Body"]["Items"][number];

/** An open category has a row, a closed one has none. */
export const openedSetting = (Fkey: number, isOpen: boolean): Setting => ({
  FkeyType: "ImageCategoryExpanded",
  Fkey,
  ValueString: isOpen ? "" : null,
});
export const widthSetting = (width: number): Setting => ({
  FkeyType: "ImageSelectorWidth",
  Fkey: 0,
  ValueString: String(width),
});

/** So long somebody may go on opening and closing before it is sent. */
const REST = 400;

const waiting = new Map<string, Setting>();
/** For whom they wait, by the number of the sign-in. */
let owner: string | undefined;
let last: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Sent together and one after the other, so that what was chosen last is what stays. If it can't be kept, it lasts until this person logs off:
 * nobody needs to hear of it.
 */
export function keep(settings: readonly Setting[]): void {
  const session = currentSession()?.SessionId;
  if (owner !== session) waiting.clear();
  owner = session;
  // Number 0 is "Without a category", which is none.
  for (const one of settings)
    if (one.FkeyType !== "ImageCategoryExpanded" || one.Fkey) waiting.set(`${one.FkeyType} ${one.Fkey}`, one);
  clearTimeout(timer);
  if (waiting.size > 0) timer = setTimeout(() => (last = last.then(send)), REST);
}

async function send(): Promise<void> {
  const Items = [...waiting.values()];
  waiting.clear();
  // Never in the name of who came after.
  if (Items.length === 0 || !owner || currentSession()?.SessionId !== owner) return;
  // By itself, so that it doesn't keep anybody signed in.
  const options = { background: true, idempotencyKey: crypto.randomUUID() };
  await ask("setUserOdPrefs", { Body: { Items } }, options).catch(() => {});
}
