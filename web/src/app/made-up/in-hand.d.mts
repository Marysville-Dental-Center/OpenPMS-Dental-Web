// SPDX-License-Identifier: AGPL-3.0-or-later
interface Hand {
  save: string | null;
  reads: ReadonlySet<string>;
}
export function handOf(
  asked: { Save?: { Method: string; Address: string }; Reads?: readonly string[] },
  list: string,
): Hand | null;
export function isInHandsOf(hand: Hand, name: string, headers: Readonly<Record<string, string | undefined>>): boolean;
