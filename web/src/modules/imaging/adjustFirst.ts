// SPDX-License-Identifier: AGPL-3.0-or-later
// A mount whose layout says "Adj Mode After Series" opens in Adjust after X-rays were taken for it (ControlImages.Acquire.cs,
// RefreshAfterCaptureSession). In memory only, and for the one opening that follows.

let wanted: number | null = null;

export const wantAdjust = (mountNum: number): void => {
  wanted = mountNum;
};

/** Whether this opening was asked for so. Asking doesn't end it, as React may ask twice: `adjustBegun` does. */
export const isAdjustWanted = (mountNum: number): boolean => wanted === mountNum;
export const adjustBegun = (): void => {
  wanted = null;
};
