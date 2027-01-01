// SPDX-License-Identifier: AGPL-3.0-or-later
// When each popup came up last in this window (Last Viewed of FormPopupsForFam). Nothing of it is stored, and it ends with the session.

const last = new Map<number, number>();

/** Times in milliseconds, by this computer's clock. */
export const cameUp = (PopupNum: number, now = Date.now()): void => void last.set(PopupNum, now);
export const lastSeen = (PopupNum: number): number | null => last.get(PopupNum) ?? null;
export const forgetSeen = (): void => last.clear();
