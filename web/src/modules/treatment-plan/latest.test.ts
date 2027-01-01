// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useOnLatest } from "./latest";

const open = () =>
  renderHook(({ now, version }) => useOnLatest(now, version), {
    initialProps: { now: { Fee: 100, Note: "Old", Dx: "" }, version: '"1"' },
  });

test("what nobody here has touched follows the record, and what is typed stays", () => {
  const { result, rerender } = open();
  act(() => result.current.change({ Note: "Mine" }));
  rerender({ now: { Fee: 120, Note: "Old", Dx: "" }, version: '"2"' });
  expect(result.current.draft).toEqual({ Fee: 120, Note: "Mine", Dx: "" });
  expect(result.current.isClash).toBe(false);
});

test("where both have changed the same, mine stays and it is said; also after one more change beside it", () => {
  const { result, rerender } = open();
  act(() => result.current.change({ Note: "Mine" }));
  rerender({ now: { Fee: 100, Note: "Theirs", Dx: "" }, version: '"2"' });
  expect(result.current.draft.Note).toBe("Mine");
  expect(result.current.isClash).toBe(true);
  rerender({ now: { Fee: 90, Note: "Theirs", Dx: "" }, version: '"3"' });
  expect(result.current.draft).toEqual({ Fee: 90, Note: "Mine", Dx: "" });
  expect(result.current.isClash).toBe(true);
});

test("the same record drawn once more changes nothing", () => {
  const { result, rerender } = open();
  act(() => result.current.change({ Dx: "K02" }));
  rerender({ now: { Fee: 100, Note: "Old", Dx: "" }, version: '"1"' });
  expect(result.current.draft.Dx).toBe("K02");
});
