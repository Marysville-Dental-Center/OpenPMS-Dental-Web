// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, vi } from "vitest";

test("a save without the version that the server wants is refused, whatever server a test has", async () => {
  const heard: string[] = [];
  vi.stubGlobal("fetch", async (address: string) => {
    heard.push(address);
    return Response.json({});
  });
  const send = (address: string, method: string, headers = {}) => fetch(address, { method, headers });
  const refused = await send("/api/v1/claims/14/Delete", "POST");
  expect(refused.status).toBe(400);
  expect(await refused.json()).toMatchObject({
    code: "validation_failed",
    errors: { "If-Match": [{ code: "required" }] },
  });
  expect(heard).toEqual([]);
  await send("/api/v1/claims/14/Delete", "POST", { "If-Match": '"1"' });
  await send("/api/v1/claims/14/Edit", "GET");
  await send("/api/v1/claims/Send", "POST");
  expect(heard).toHaveLength(3);
});
