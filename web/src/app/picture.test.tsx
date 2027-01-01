// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../api/client";
import { newMemory } from "./data";
import { usePatients, usePictureOf } from "./patient";
import { troubleOf } from "./problems";

let features: string[] = [];
const asked: { Parts?: string[] }[] = [];
beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal("fetch", async (address: string, { body }: { body?: string } = {}) => {
    if (address.endsWith("/capabilities"))
      return Response.json({ Parts: [{ Resources: [{ Path: "/patients", Features: features }] }] });
    const wanted = JSON.parse(body ?? "{}");
    asked.push(wanted);
    const Picture = wanted.Parts ? { Picture: { DocNum: 77 } } : {};
    return Response.json({ Items: [{ PatNum: 912, LName: "Demo", ...Picture }], HasMore: false });
  });
});
afterEach(() => void vi.unstubAllGlobals());

function Who() {
  const picture = usePictureOf(912);
  const name = usePatients([912]).rows?.[0]?.LName;
  return <p>{`${name} ${picture ?? "no picture"}`}</p>;
}
const show = () =>
  render(
    <QueryClientProvider client={newMemory()}>
      <Who />
    </QueryClientProvider>,
  );

test("the picture is asked by itself, and only of a server that says it has it", async () => {
  features = ["PatientMerge"];
  const { unmount } = show();
  await screen.findByText("Demo no picture");
  await new Promise((done) => setTimeout(done, 30));
  expect(asked.every(({ Parts }) => Parts === undefined)).toBe(true);
  unmount();

  features = ["PatientMerge", "SearchPictures"];
  show();
  await screen.findByText("Demo 77");
  // The name doesn't wait for it.
  await waitFor(() => expect(asked.filter(({ Parts }) => Parts === undefined)).toHaveLength(2));
  expect(asked.filter(({ Parts }) => Parts)).toEqual([expect.objectContaining({ PatNums: [912], Parts: ["Picture"] })]);
});

test("a page that is newer than its web server says what is going on", () => {
  const error = new ApiError({ type: "", title: "", status: 404, code: "operation_not_allowed" }, null);
  expect(troubleOf(error)).toMatchObject({ title: "The server is being updated", isAway: false });
});
