// SPDX-License-Identifier: AGPL-3.0-or-later
// For the tests of the eForms.
interface Asked {
  method: string;
  path: string;
  given: unknown;
  request: { headers: Record<string, string> };
}
export function eFormAnswers(world: {
  refuse: (status: number, code: string, title: string) => Error;
  tell: (type: string, form: { EFormNum: number; PatNum: number; Description: string }) => void;
  now: () => string;
}): (asked: Asked) => { body: unknown; etag?: string } | undefined;
