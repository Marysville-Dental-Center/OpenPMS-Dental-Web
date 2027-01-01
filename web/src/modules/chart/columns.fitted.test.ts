// SPDX-License-Identifier: AGPL-3.0-or-later
// How the columns of the progress notes share a narrower list.
import { expect, test } from "vitest";
import type { Column } from "../../ui/grid/arrange";
import { fitted } from "./columns";
import type { Line } from "./rows";

const column = (id: string, width: number): Column<Line> => ({ id, head: id, width, text: () => "" }) as Column<Line>;
const columns = [column("Date", 80), column("Description", 260), column("Prov", 90), column("User", 90)];
const sum = (all: readonly Column<Line>[]) => all.reduce((before, { width }) => before + width, 0);

test("where there is room, and as long as the width isn't known, they stay as they are", () => {
  expect(fitted(columns, 1200)).toBe(columns);
  expect(fitted(columns, 0)).toBe(columns);
});

test("with less room all that may grow narrower do, and then it fits", () => {
  const less = fitted(columns, 520);
  expect(sum(less)).toBeLessThanOrEqual(520);
  expect(less[1]?.width).toBeLessThan(260);
  expect(less[2]?.width).toBeLessThan(90);
});

test("none grows narrower than what stands in it needs", () => {
  const least = fitted(columns, 200);
  expect(least[1]?.width).toBe(104);
  expect(least).toEqual(fitted(columns, 100));
});
