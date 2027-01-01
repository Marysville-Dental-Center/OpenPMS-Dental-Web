// SPDX-License-Identifier: AGPL-3.0-or-later
interface Hand {
  saves: ReadonlySet<string>;
  reads: ReadonlySet<string>;
}
export function handOf(
  asked: { Saves?: readonly { Method: string; Address: string; Body?: object }[]; Reads?: readonly string[] },
  list: string,
): Hand | null;
export function isInHandsOf(hand: Hand, name: string, headers: Readonly<Record<string, string | undefined>>): boolean;
