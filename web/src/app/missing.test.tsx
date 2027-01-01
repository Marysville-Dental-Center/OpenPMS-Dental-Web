// SPDX-License-Identifier: AGPL-3.0-or-later
// The file with the operations' tables doesn't come: after an update while the page is open, or on a bad line. Nothing was sent then. It is said in
// words, with a try again, and with the way out when the file is gone for good.
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ask, giveBack, setSession } from "../api/client";
import { PartMissing } from "../api/tables";
import { newMemory, useApi } from "./data";
import { Frame } from "./Frame";
import { NotRead } from "./NotRead";
import { useSave } from "./saving";

/** How many more times the file doesn't come. */
const missing = vi.hoisted(() => ({ times: 0 }));
vi.mock("../api/tables", async (original) => {
  const real = await original<typeof import("../api/tables")>();
  return {
    ...real,
    tables: () => (missing.times > 0 ? undefined : real.tables()),
    loadTables: async () => {
      if (missing.times === 0) return real.loadTables();
      missing.times -= 1;
      throw new real.PartMissing("The tables of the operations are missing.");
    },
  };
});

const asked: string[] = [];
beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      close() {}
    },
  );
  vi.stubGlobal("fetch", async (address: string, { method = "GET" }: RequestInit = {}) => {
    asked.push(`${method} ${address}`);
    if (address === "/app/session")
      return Response.json({
        SessionId: "s",
        CsrfToken: "c",
        User: { UserNum: 1, UserName: "Fran Dummy" },
        EndsAt: "2030-01-01T00:00:00Z",
        IdleMinutes: null,
        Workstation: { Name: "", IsShared: false, HasHelper: false },
        Version: "0",
      });
    return Response.json({ PatNum: 912, TimeZone: "America/Los_Angeles" });
  });
});
afterEach(() => {
  cleanup();
  missing.times = 0;
  setSession(null);
  vi.unstubAllGlobals();
});
const toServer = () => asked.filter((one) => one.includes("/api/v1/"));

function Reading() {
  const { data, error, refetch } = useApi("getPatient", { Path: { PatNum: 912 } });
  if (error) return <NotRead error={error} onRetry={() => void refetch()} />;
  return <p>{data ? "It is here" : "On its way"}</p>;
}
function Saving() {
  const { save } = useSave("updatePatient");
  const [said, setSaid] = useState("");
  const change = async () => {
    const saved = await save({ Path: { PatNum: 912 }, Body: { Preferred: "Annie" } }, { etag: '"1"' });
    setSaid(saved.ok ? "Saved" : String((saved.error as Error).name));
  };
  return (
    <>
      <button type="button" onClick={() => void change()}>
        Save
      </button>
      <p>{said}</p>
    </>
  );
}
const show = (what: React.ReactNode) => render(<QueryClientProvider client={newMemory()}>{what}</QueryClientProvider>);

test("a read says that a part of the page is missing, and is there after a try again", async () => {
  // It tries twice more by itself.
  missing.times = 3;
  show(<Reading />);
  await screen.findByText("A part of the page is missing");
  expect(screen.getByText(/Open PMS has a new version/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Load the page anew" })).toBeTruthy();
  expect(toServer()).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("It is here");
});

test("a save that never left isn't taken for one whose answer was lost", async () => {
  missing.times = 1;
  show(<Saving />);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("PartMissing");
  expect(toServer()).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await screen.findByText("Saved");
  expect(toServer()).toHaveLength(1);
});

test("the whole page: words and a way on in the place of the page, and no dead one", async () => {
  missing.times = 1_000;
  history.replaceState(null, "", "/appointments/book");
  render(<Frame />);
  const way = await screen.findAllByRole("button", { name: "Load the page anew" }, { timeout: 20_000 });
  expect(way.length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Open PMS has a new version/).length).toBeGreaterThan(0);
  missing.times = 0;
  fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0] as HTMLElement);
  await waitFor(() => expect(screen.queryByText(/Open PMS has a new version/)).toBeNull());
});

test("who holds something and closes the window without the tables gives up quietly", async () => {
  missing.times = 1;
  expect(() => giveBack("giveBackClaimEditLock", { Path: { ClaimNum: 1 }, Body: {} } as never)).not.toThrow();
  await expect(ask("getPatient", { Path: { PatNum: 912 } })).rejects.toBeInstanceOf(PartMissing);
});
