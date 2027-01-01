// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { ApiError } from "../../api/client";
import type { Saved } from "../../app/saving";
import { type DefaultChange, type DefaultRow, useAsDefault } from "./asDefault";

const rows = (note: string, days: string): DefaultRow[] => [
  { PrefName: "Note", ValueString: note },
  { PrefName: "Days", ValueString: days },
];
/** What a form with this note and 30 days would change. */
const changes = (note: string, begun: readonly DefaultRow[]): DefaultChange[] =>
  rows(note, "30").flatMap(({ PrefName = "", ValueString = "" }) => {
    const old = begun.find((one) => one.PrefName === PrefName)?.ValueString ?? null;
    return old === ValueString ? [] : [{ PrefName, ValueString, ValueOld: old }];
  });
const good = { ok: true, data: {}, etag: null } as unknown as Saved<"savePreferences">;
const faster = new ApiError({ type: "", title: "", status: 409, code: "changed_elsewhere" }, null);
const bad = { ok: false, error: faster } as Saved<"savePreferences">;

test("only what was changed here is sent, whatever a colleague has changed meanwhile", async () => {
  const { result, rerender } = renderHook(({ now }) => useAsDefault(now), { initialProps: { now: rows("old", "30") } });
  const sent: DefaultChange[][] = [];
  const send = (note: string, answer = good) =>
    act(async () => {
      await result.current.send(changes(note, result.current.begun), async (items) => {
        sent.push(items);
        return answer;
      });
    });
  // Somebody else has another number of days by now: it stays theirs.
  rerender({ now: rows("old", "60") });
  await send("mine");
  expect(sent).toEqual([[{ PrefName: "Note", ValueString: "mine", ValueOld: "old" }]]);
  await send("mine");
  expect(sent).toHaveLength(1);
  // The same one: refused first, as nobody here has seen it, and then mine takes its place.
  rerender({ now: rows("theirs", "60") });
  await send("again", bad);
  expect(sent.at(-1)).toEqual([{ PrefName: "Note", ValueString: "again", ValueOld: "mine" }]);
  await send("again");
  expect(sent.at(-1)).toEqual([{ PrefName: "Note", ValueString: "again", ValueOld: "theirs" }]);
});
