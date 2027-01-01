// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { licenses } from "./licenses";

test("each license text is there", async () => {
  expect(await licenses.LICENSE()).toContain("GNU AFFERO GENERAL PUBLIC LICENSE");
  expect(await licenses["LICENSE-GPL-3.0.txt"]()).toContain("GNU GENERAL PUBLIC LICENSE");
  expect((await licenses.NOTICE()).length).toBeGreaterThan(500);
});
