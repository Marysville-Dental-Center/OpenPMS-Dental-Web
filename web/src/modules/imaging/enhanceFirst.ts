// SPDX-License-Identifier: AGPL-3.0-or-later
// "Enhance" of an image beside the list or in a mount opens it large, at its controls. In memory only, and for the one opening that follows.

let wanted: number | null = null;

export const wantEnhance = (docNum: number): void => {
  wanted = docNum;
};

/** Whether this opening was asked for so. The next one isn't. */
export function isEnhanceWanted(docNum: number): boolean {
  const is = wanted === docNum;
  wanted = null;
  return is;
}
