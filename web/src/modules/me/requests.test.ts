// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { operationAt, summed, timesOf } from "./requests";

test("an operation is named and never the patient in its address", () => {
  expect(operationAt("/api/v1/familymodules/912")).toBe("getFamilyModule");
  expect(operationAt("/api/v1/insplans/Shown")).toBe("listInsPlansShown");
  expect(operationAt("/api/v1/nothing/912/like/this")).toBe("Another operation");
  expect(operationAt("/app/session")).toBe("The web server itself");
  expect(operationAt("/assets/me-abc.js")).toBe("A file of the page");
});

test("the times of each, the slowest first, without the line that stays open", () => {
  const one = (name: string, duration: number) => ({ name: `http://localhost${name}`, duration, transferSize: 100 });
  const rows = summed([
    one("/api/v1/familymodules/1", 100),
    one("/api/v1/familymodules/2?x=3", 300),
    one("/api/v1/health", 20),
    one("/app/events", 90_000),
  ]);
  expect(rows).toEqual([
    { name: "getFamilyModule", count: 2, average: 200, longest: 300, size: 200 },
    { name: "getHealth", count: 1, average: 20, longest: 20, size: 100 },
  ]);
  expect(JSON.stringify(rows)).not.toMatch(/familymodules/);
  expect(timesOf([10, 20, 31.26])).toEqual({ average: 20.4, least: 10, most: 31.3 });
});
