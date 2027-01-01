// SPDX-License-Identifier: AGPL-3.0-or-later
/** The number of a record, as an address has it. */
export const numberIn = (text: string | undefined): number | null =>
  text && /^[1-9]\d{0,17}$/.test(text) && Number.isSafeInteger(Number(text)) ? Number(text) : null;
