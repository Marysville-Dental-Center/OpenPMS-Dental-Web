// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests that use the made-up answers.
export class Problem extends Error {
  problem: { status: number; code: string; title: string };
}
