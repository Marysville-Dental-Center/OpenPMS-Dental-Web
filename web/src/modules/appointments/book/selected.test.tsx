// SPDX-License-Identifier: AGPL-3.0-or-later
// Which appointment the book marks while its panels are open.
import { cleanup, render, screen } from "@testing-library/react";
import { useLayoutEffect } from "react";
import { afterEach, expect, test } from "vitest";
import { CoveredBy } from "../../../ui/covered";
import { isShown, useShownAppointment, useShows } from "./selected";

afterEach(cleanup);

function Card({ AptNum }: { AptNum: number }) {
  useShows(AptNum);
  return null;
}
const Book = () => <p>{`marked: ${useShownAppointment() ?? "none"}`}</p>;

test("a second appointment over the first is marked, and the first one again when it comes back", () => {
  const book = (open: readonly number[]) => (
    <>
      <Book />
      {open.map((AptNum) => (
        <CoveredBy key={AptNum} value={AptNum !== open.at(-1)}>
          <Card AptNum={AptNum} />
        </CoveredBy>
      ))}
    </>
  );
  const { rerender } = render(book([4]));
  expect(screen.getByText("marked: 4")).toBeTruthy();
  rerender(book([4, 5]));
  expect(screen.getByText("marked: 5")).toBeTruthy();
  rerender(book([4]));
  expect(screen.getByText("marked: 4")).toBeTruthy();
  rerender(book([]));
  expect(screen.getByText("marked: none")).toBeTruthy();
});

const now: boolean[] = [];
/** `now` is asked in the step in which the page changes, as by an answer that comes right after it. */
function Panels({ kind }: { kind: "shown" | "covered" | "gone" }) {
  useLayoutEffect(() => void now.push(isShown(4)));
  return (
    kind !== "gone" && (
      <CoveredBy value={kind === "covered"}>
        <Card AptNum={4} />
      </CoveredBy>
    )
  );
}

test("one that is gone or covered counts as not shown at once: an action that ends just then closes no other panel", () => {
  const { rerender } = render(<Panels kind="shown" />);
  for (const kind of ["covered", "shown", "gone"] as const) rerender(<Panels kind={kind} />);
  expect(now).toEqual([true, false, true, false]);
});
