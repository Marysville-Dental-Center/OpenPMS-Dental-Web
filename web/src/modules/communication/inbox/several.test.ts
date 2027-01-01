// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { hideInOfDeleted } from "../email/places";
import type { Row } from "./question";
import { deletionOf, hideInAfter, oneByOne, toMark } from "./several";

const row = (more: object) => ({ PatNum: null, HideIn: [], SentOrReceived: "Received", ...more }) as unknown as Row;

test("a place that nobody touched stays with each message as it is, also one that isn't offered", () => {
  const one = row({ HideIn: ["ApptEdit", "AccountProgNotes"] });
  expect(hideInAfter(one, new Map([["EmailInbox", false]]))).toEqual(["AccountProgNotes", "EmailInbox", "ApptEdit"]);
  expect(hideInAfter(one, new Map([["ApptEdit", true]]))).toEqual(["AccountProgNotes"]);
  // Nothing to save.
  expect(hideInAfter(one, new Map([["ApptEdit", false]]))).toBeNull();
  expect(hideInAfter(one, new Map())).toBeNull();
});

test("Delete of one with a patient hides it in two places and takes no other mark off", () => {
  expect(hideInOfDeleted(row({}))).toEqual(["EmailInbox", "ApptEdit"]);
  expect(hideInOfDeleted(row({ HideIn: ["ChartProgNotes"] }))).toEqual(["EmailInbox", "ApptEdit", "ChartProgNotes"]);
  expect(hideInOfDeleted(row({ HideIn: ["EmailInbox", "ApptEdit"] }))).toBeNull();
});

test("the button of the question has the numbers", () => {
  const [own, nobody] = [row({ PatNum: 912 }), row({})];
  expect(deletionOf([nobody]).yes).toBe("Delete 1");
  expect(deletionOf([own, own]).yes).toBe("Hide 2");
  expect(deletionOf([own, nobody, nobody]).yes).toBe("Delete 2, hide 1");
  expect(deletionOf([own]).text).not.toContain("undone");
});

test("only what changes is marked; an encrypted one that nobody could open is left", () => {
  const all = ["Received", "Read", "ReceivedDirect", "ReceivedEncrypted", "Sent"].map((state) =>
    row({ SentOrReceived: state }),
  );
  expect(toMark(all, true).map(({ SentOrReceived }) => SentOrReceived)).toEqual(["Received", "ReceivedDirect"]);
  expect(toMark(all, false).map(({ SentOrReceived }) => SentOrReceived)).toEqual(["Read"]);
});

test("one after the other, until one is refused", async () => {
  const rows = [1, 2, 3].map((EmailMessageNum) => row({ EmailMessageNum }));
  const went: [number, boolean][] = [];
  const outcome = await oneByOne(
    rows,
    async ({ EmailMessageNum }, isLast) => {
      went.push([EmailMessageNum, isLast]);
      return EmailMessageNum === 2 ? { ok: false, error: "no" } : null;
    },
    () => {},
  );
  expect(went).toEqual([
    [1, false],
    [2, false],
  ]);
  expect(outcome).toEqual({ done: [rows[0]], stopped: { row: rows[1], error: "no" } });
});
