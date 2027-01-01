// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { useDraft } from "./useDraft";

interface Row {
  Note: string;
  Phone: string;
}
const draftOf = (row: Row) => row;
const first = { data: { Note: "Old", Phone: "1" }, etag: "a" };
const newer = { data: { Note: "Old", Phone: "2" }, etag: "b" };

test("while somebody types, a newer row in the background changes neither the version of the save nor what it is compared with", () => {
  const { result, rerender } = renderHook(({ read }) => useDraft(read, draftOf), { initialProps: { read: first } });
  act(() => result.current.setDraft((now) => ({ ...now, Note: "Mine" })));
  rerender({ read: newer });
  expect(result.current.etag).toBe("a");
  expect(result.current.now).toEqual(first.data);
  act(() => void result.current.goOnWith(newer));
  expect(result.current.etag).toBe("b");
  expect(result.current.draft).toEqual({ Note: "Mine", Phone: "2" });
});

test("as long as nobody types, the newer row shows", () => {
  const { result, rerender } = renderHook(({ read }) => useDraft(read, draftOf), { initialProps: { read: first } });
  rerender({ read: newer });
  expect([result.current.etag, result.current.draft.Phone]).toEqual(["b", "2"]);
});
