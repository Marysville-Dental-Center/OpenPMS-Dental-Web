// SPDX-License-Identifier: AGPL-3.0-or-later
export interface PretendFile {
  bytes: Uint8Array<ArrayBuffer>;
  type: string;
  headers?: Record<string, string>;
}
export interface PretendRefusal {
  refused: number;
  code: string;
  title: string;
}
export function imagesAnswer(
  method: string,
  url: URL,
  patients: readonly { PatNum: number }[],
): object | PretendFile | PretendRefusal | null | undefined;
export function withImageLists<Answer>(answer: Answer): Answer;
/** As it was at the beginning. */
export function forgetSaves(): void;
/** What `withImageLists` adds. */
export const lists: {
  Prefs: { PrefNum: number; PrefName: string; ValueString: string }[];
  MountItemDefs: object[];
  MountItemDefGuides: object[];
};
