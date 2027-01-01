// SPDX-License-Identifier: AGPL-3.0-or-later
// Which appointment the book marks while its panels are open.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { CoveredBy } from "../../../ui/covered";
import { useShownAppointment, useShows } from "./selected";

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
