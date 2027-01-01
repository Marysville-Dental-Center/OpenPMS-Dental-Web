// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { changedElsewhere, otherText, useBegun } from "./begun";

const old = changedElsewhere;
const start = () =>
  renderHook(({ isTyping, etag }: { isTyping: boolean; etag: string }) => useBegun(isTyping, { etag }), {
    initialProps: { isTyping: false, etag: "1" },
  });

test("the version is that of the beginning, until theirs was refused and is there", () => {
  const { result, rerender } = start();
  rerender({ isTyping: false, etag: "2" });
  expect(result.current).toMatchObject({ from: { etag: "2" }, isOther: false });
  rerender({ isTyping: true, etag: "2" });
  rerender({ isTyping: true, etag: "3" });
  expect(result.current).toMatchObject({ from: { etag: "2" }, isOther: true });
  // A lost answer says nothing about a colleague.
  act(() => result.current.refused(new TypeError("Failed to fetch")));
  expect(result.current.from.etag).toBe("2");
  act(() => result.current.refused(old));
  // Theirs still stands beside what one typed.
  expect(result.current).toMatchObject({ from: { etag: "3" }, first: { etag: "2" }, isOther: true });
  // The next colleague isn't written over either.
  rerender({ isTyping: true, etag: "4" });
  expect(result.current.from.etag).toBe("3");
});

test("refused before theirs is here: it goes on from theirs when it comes", () => {
  const { result, rerender } = start();
  rerender({ isTyping: true, etag: "1" });
  act(() => result.current.refused(old));
  expect(result.current.from.etag).toBe("1");
  rerender({ isTyping: true, etag: "2" });
  expect(result.current.from.etag).toBe("2");
});

test("one's own save isn't a colleague's: its answer has the record's version alone", () => {
  const { result, rerender } = start();
  rerender({ isTyping: true, etag: '"ab.1"' });
  rerender({ isTyping: true, etag: '"ab"' });
  expect(result.current.isOther).toBe(false);
  rerender({ isTyping: true, etag: '"cd.1"' });
  expect(result.current.isOther).toBe(true);
});

test("only what somebody has changed is sent, also when a colleague has changed something else meanwhile", () => {
  const { result, rerender } = renderHook(
    (now: { Day: string; Note: string; Teeth: number[] }) => useBegun(true, now),
    {
      initialProps: { Day: "2027-01-04", Note: "", Teeth: [3] },
    },
  );
  rerender({ Day: "2027-02-01", Note: "", Teeth: [3] });
  act(() => result.current.refused(old));
  // The form still shows the day with which it opened.
  expect(result.current.changes({ Day: "2027-01-04", Note: "Mine", Teeth: [3] })).toEqual({ Note: "Mine" });
  expect(result.current.changes({ Day: "2027-01-04", Note: "", Teeth: [3] })).toEqual({});
});

test("who begins again begins with what is stored then", () => {
  const { result, rerender } = start();
  rerender({ isTyping: true, etag: "1" });
  rerender({ isTyping: true, etag: "2" });
  rerender({ isTyping: false, etag: "2" });
  rerender({ isTyping: true, etag: "2" });
  expect(result.current).toMatchObject({ from: { etag: "2" }, isOther: false });
  expect(otherText("")).toBe("Someone else changed this just now. Stored now: nothing");
});
