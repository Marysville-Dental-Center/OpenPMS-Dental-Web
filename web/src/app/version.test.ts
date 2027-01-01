// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { isSameVersion } from "./version";

test("the version in the answer of a save is that of the read after it", () => {
  expect(isSameVersion('"ab12"', '"ab12.77f"')).toBe(true);
  expect(isSameVersion('W/"ab12.1"', "ab12.2")).toBe(true);
  expect(isSameVersion('"ab12.77f"', '"cd34.77f"')).toBe(false);
  expect(isSameVersion('"ab1"', '"ab12"')).toBe(false);
  expect(isSameVersion(null, null)).toBe(false);
  // A page that keeps the content itself as the version.
  expect(isSameVersion('{"Amount":1.5}', '{"Amount":1.6}')).toBe(false);
  expect(isSameVersion('"ab12"', undefined)).toBe(false);
});
