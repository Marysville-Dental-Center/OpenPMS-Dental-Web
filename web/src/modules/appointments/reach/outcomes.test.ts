// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../../../api/client";
import { outcomeOf, textRefused } from "./outcomes";
import { forgetUnsure, isUnsure, noteUnsure, OpenSends } from "./unsure";

const refused = (status: number, code: string) => new ApiError({ type: "", title: "No", status, code }, null);

test("what is one person's goes on to the next, what is everybody's halts and blames nobody", () => {
  for (const code of ["opted_out", "no_text_consent", "do_not_contact"])
    expect(outcomeOf(refused(409, code), true)).toMatchObject({ is: "refused" });
  expect(outcomeOf(refused(422, "not_textable"), true).stops).toBeUndefined();
  for (const [status, code] of [
    [409, "quiet_hours"],
    [409, "sending_disabled"],
    [429, "daily_limit"],
    [503, "consent_unknown"],
    [503, "sending_limit"],
    [409, "unsubscribe_page_not_set"],
    [401, "session_ended"],
    [403, "permission_denied"],
  ] as const) {
    const outcome = outcomeOf(refused(status, code), true);
    expect(outcome.is, code).toBe("waiting");
    expect(outcome.stops, code).toBeTruthy();
  }
});

test("without an answer to a send nobody knows; without one to a question nothing went", () => {
  const lost = new TypeError("Failed to fetch");
  expect(outcomeOf(lost, true)).toMatchObject({ is: "doubt", isOpen: true, stops: expect.any(String) });
  expect(outcomeOf(refused(500, "internal"), true).is).toBe("doubt");
  expect(outcomeOf(lost, false)).toMatchObject({ is: "waiting", stops: expect.any(String) });
  expect(outcomeOf(refused(503, "api_unreachable"), true).is).toBe("waiting");
  expect(textRefused("limit_reached").stops).toBeTruthy();
  expect(textRefused("invalid").stops).toBeUndefined();
});

test("several of a family may have one number, and each has a message of their own", () => {
  forgetUnsure();
  const [child, other] = [912, 913].map((PatNum) => ({ PatNum, to: "(503)555-0101" })) as [never, never];
  noteUnsure(child, true);
  expect([isUnsure(child), isUnsure(other)]).toEqual([true, false]);
  expect(isUnsure({ PatNum: 912, to: "+1 503 555 0101" })).toBe(true);
  const open = new OpenSends();
  open.went(child, "A", new TypeError("Failed to fetch"));
  expect([open.isAnother(child, "A"), open.isAnother(child, "B"), open.isAnother(other, "B")]).toEqual([
    false,
    true,
    false,
  ]);
});
