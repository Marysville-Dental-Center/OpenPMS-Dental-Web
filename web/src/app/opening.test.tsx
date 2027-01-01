// SPDX-License-Identifier: AGPL-3.0-or-later
// By which module a page opens a patient, and when the page before it has done so already. What it means for a page: the tests of Perio and
// Communication.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { newMemory, useApi } from "./data";
import { anyModule, useOpening } from "./opening";

let memory: QueryClient;
let granted: string[];
let openings: string[];
let hold: Promise<unknown> | null;
beforeEach(() => {
  memory = newMemory();
  granted = ["AccountModule", "FamilyModule", "ChartModule"];
  openings = [];
  hold = null;
  vi.stubGlobal("fetch", async (address: string, { headers }: RequestInit = {}) => {
    const isOpening = address.includes("modules/") && !new Headers(headers).has("Openpms-Background");
    if (isOpening) openings.push(address.replace("/api/v1", ""));
    if (isOpening && hold) await hold;
    const answer = address.includes("/auth/me") ? { Permissions: granted.map((PermType) => ({ PermType })) } : {};
    return new Response(JSON.stringify(answer), { headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A page that reads the whole account, as Overview does. */
const account = { Path: { PatNum: 912 }, Query: { Parts: ["CommLog" as const] } };
const Account = () => <p>{useApi("getAccountModule", account, { opens: 912 }).isSuccess ? "The account" : ""}</p>;
function Here({ PatNum }: { PatNum: number }) {
  const { isOpen, blocked } = useOpening(PatNum, anyModule);
  return <p>{isOpen ? `Open ${PatNum}` : blocked ? `Needs ${blocked.needs}` : "Not yet"}</p>;
}
const page = (inside: ReactNode) => <QueryClientProvider client={memory}>{inside}</QueryClientProvider>;

test("the first module that the person may see, and nothing at all without any", async () => {
  for (const [rights, opening] of [
    [["AccountModule", "FamilyModule", "ChartModule"], "/accountmodules/912?Entries=false"],
    [["ChartModule", "FamilyModule"], "/familymodules/912?Parts=DiscountPlan"],
    [["ChartModule"], "/chartmodules/912?Parts=Specialty"],
  ] as const) {
    granted = [...rights];
    openings = [];
    memory = newMemory();
    render(page(<Here PatNum={912} />));
    await screen.findByText("Open 912");
    expect(openings).toEqual([opening]);
    cleanup();
  }
  granted = ["AppointmentsModule"];
  openings = [];
  memory = newMemory();
  render(page(<Here PatNum={912} />));
  await screen.findByText("Needs Account Module,Family Module,Chart Module");
  expect(openings).toEqual([]);
});

test("who comes from a page that opened the patient by the same module has it open; another patient not", async () => {
  const { rerender } = render(page([<Account key="a" />, <Rights key="r" />]));
  await screen.findByText("The account");
  await screen.findByText("Known");
  rerender(page(<Here key="b" PatNum={912} />));
  await screen.findByText("Open 912");
  expect(openings).toEqual(["/accountmodules/912?Parts=CommLog"]);
  rerender(page(<Here key="c" PatNum={913} />));
  await screen.findByText("Open 913");
  expect(openings).toEqual(["/accountmodules/912?Parts=CommLog", "/accountmodules/913?Entries=false"]);
  // Each page that opens a patient by itself does so anew.
  rerender(page(<Here key="d" PatNum={913} />));
  await waitFor(() => expect(openings).toHaveLength(3));
});
const Rights = () => <p>{useApi("getAuthMe", {}).isSuccess ? "Known" : ""}</p>;

test("a page that was left before the API had answered has opened nothing", async () => {
  const first = render(page([<Account key="a" />, <Rights key="r" />]));
  await screen.findByText("The account");
  first.unmount();
  // Entered again: its old answer shows, and the opening is on its way.
  let answer = () => {};
  hold = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const { rerender } = render(page([<Account key="a" />, <Rights key="r" />]));
  await screen.findByText("The account");
  await waitFor(() => expect(openings).toHaveLength(2));
  rerender(page(<Here key="b" PatNum={912} />));
  expect(screen.queryByText("Open 912")).toBeNull();
  await act(async () => answer());
  await screen.findByText("Open 912");
  expect(openings.at(-1)).toBe("/accountmodules/912?Entries=false");
});
