// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { becameText } from "./EraClaims";

test("claims of the next insurance: how many were sent, and how many wait", () => {
  expect(becameText(1, 1)).toBe("1 claim of the next insurance sent");
  expect(becameText(1, 0)).toBe("1 claim of the next insurance waits to be sent");
  expect(becameText(3, 1)).toBe("1 claim of the next insurance sent, 2 claims of the next insurance wait to be sent");
});
