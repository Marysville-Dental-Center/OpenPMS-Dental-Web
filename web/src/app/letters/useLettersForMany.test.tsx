// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel for letters to many, as a page opens it: filled once, printed once, and kept as it was printed.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { PracticeTime } from "../clock";
import { newMemory } from "../data";
import { NoticeProvider } from "../notice";
import { SidePanelProvider, useSidePanel } from "../panel";
import { useLettersForMany } from "./useLettersForMany";

giveSizes();
const people = [
  { PatNum: 912, name: "Demo, Ines", about: "Recall due 11/20/2026" },
  { PatNum: 871, name: "Specimen, Gina" },
  { PatNum: 440, name: "Model, Carla" },
  { PatNum: 655, name: "Test, Ben" },
];
interface Asked {
  path: string;
  key: string | null;
  // biome-ignore lint/suspicious/noExplicitAny: what is sent is looked at member by member
  body: any;
}
let asked: Asked[];
/** Answers in the place of the made-up ones, for a save of these patients. */
let refused: Map<number, () => Response | Promise<Response>>;
let print: ReturnType<typeof vi.fn>;
const done = vi.fn();
const of = (path: string) => asked.filter((one) => one.path === path);

const field = (FieldType: string, FieldName: string, FieldValue: string) => ({
  FieldType,
  FieldName,
  FieldValue,
  XPos: 50,
  YPos: 50,
  Width: 700,
  Height: 20,
  GrowthBehavior: "DownGlobal",
});
const say = (answer: unknown, status = 200) =>
  new Response(JSON.stringify(answer), { status, headers: { "Content-Type": "application/json" } });
async function serve(address: string, { body, headers }: RequestInit = {}) {
  const { pathname, searchParams } = new URL(address, "http://x");
  const path = pathname.replace("/api/v1", "");
  const given = body ? JSON.parse(String(body)) : undefined;
  asked.push({ path, body: given, key: new Headers(headers).get("Idempotency-Key") });
  if (path === "/capabilities") return say({ TimeZone: "America/Los_Angeles" });
  if (path === "/referencedata")
    return say({
      Items: (searchParams.get("Lists") ?? "").split(",").map((Name) => ({ Name, Version: "1", Rows: [] })),
      ServerDateTime: "2026-12-31T09:08:00-08:00",
    });
  if (path === "/sheets/FillMany")
    return say({
      Sheets: given.PatNums.filter((one: number) => one !== 655).map((PatNum: number) => ({
        RecordNum: PatNum,
        Sheet: { SheetType: "PatientLetter", PatNum, Width: 850, Height: 1100, SheetNum: 0 },
        Fields: [
          field("StaticText", "", `Dear ${PatNum}`),
          field("OutputText", "patient.address", PatNum === 871 ? "" : "12 Example Street"),
        ],
        Grids: [],
      })),
      LeftOut: [655],
    });
  if (path === "/audit/trail/Printing") return say({});
  if (path === "/sheets/SaveNew")
    return (await refused.get(given.Sheets[0].Sheet.PatNum)?.()) ?? say({ SheetNums: [1] });
  return say({ type: "", title: "Not found", status: 404, code: "not_found" }, 404);
}

beforeEach(() => {
  cleanup();
  asked = [];
  refused = new Map();
  done.mockClear();
  print = vi.fn(() => void setTimeout(() => window.dispatchEvent(new Event("afterprint"))));
  vi.stubGlobal("print", print);
  vi.stubGlobal("fetch", serve);
  setSession({
    SessionId: "s1",
    CsrfToken: "secret",
    User: { UserNum: 1, UserName: "Fran Dummy" },
    EndsAt: "2030-01-12T22:00:00Z",
    IdleMinutes: 20,
    Workstation: { Name: "FRONT-1", IsShared: false, HasHelper: false },
    Version: "0",
  } as never);
});
afterEach(() => {
  act(() => setSession(null));
  cleanup();
  vi.unstubAllGlobals();
});

function Page() {
  const { panel } = useSidePanel();
  const writeLetters = useLettersForMany();
  return (
    <main>
      <button type="button" onClick={() => writeLetters({ people, kind: "PatientLetter", onDone: done })}>
        Letters to them
      </button>
      {panel}
    </main>
  );
}
async function start() {
  const memory = newMemory();
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={memory}>
        <PracticeTime>
          <AskProvider>
            <NoticeProvider>
              <SidePanelProvider>
                <Page />
              </SidePanelProvider>
            </NoticeProvider>
          </AskProvider>
        </PracticeTime>
      </QueryClientProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory({ initialEntries: ["/one"] }) });
  render(<RouterProvider router={router as never} />);
  await press("Letters to them");
  await screen.findByText("Patient Letter");
}
const press = async (name: string | RegExp) => fireEvent.click(await screen.findByRole("button", { name }));
const saves = () => of("/sheets/SaveNew").map(({ body, key }) => ({ PatNum: body.Sheets[0].Sheet.PatNum, body, key }));

test("who can't get one and for whom something is missing is said before; one printing; what is kept is what was printed", async () => {
  await start();
  await press("Fill the letters");
  await screen.findByText("This patient is no longer there.");
  await screen.findByText("Left empty, as nothing is known: address");
  await expectNoAxeFaults(document.body);
  expect(print).not.toHaveBeenCalled();
  await press("Print 3 letters");
  await screen.findByText("Would you like to save the sheets for the selected patients?");
  expect(print).toHaveBeenCalledTimes(1);
  expect(of("/audit/trail/Printing").map(({ body }) => body.PatNum)).toEqual([912, 871, 440]);
  await press("Yes, save them");
  await screen.findByText("3 letters: saved.");
  // Nothing is filled a second time.
  expect(of("/sheets/FillMany")).toHaveLength(1);
  expect(saves().map(({ PatNum }) => PatNum)).toEqual([912, 871, 440]);
  expect(saves()[0]?.body.Sheets[0].Fields[0].FieldValue).toBe("Dear 912");
  expect(new Set(saves().map(({ key }) => key)).size).toBe(3);
  fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0] as HTMLElement);
  await waitFor(() => expect(done).toHaveBeenCalledWith({ isPrinted: true, savedFor: [912, 871, 440] }));
  expect(done).toHaveBeenCalledTimes(1);
});

test("one that fails holds up no other one, and only that one is sent again, with the same key after a lost answer", async () => {
  let isLost = true;
  refused.set(871, () => {
    if (!isLost) return say({ SheetNums: [2] });
    isLost = false;
    throw new TypeError("the line is down");
  });
  await start();
  await press("Fill the letters");
  await press("Print 3 letters");
  await press("Yes, save them");
  await screen.findByText(/2 of 3 are saved. 1 letter could not be saved./);
  await press("Save these again");
  await screen.findByText("3 letters: saved.");
  expect(saves().map(({ PatNum }) => PatNum)).toEqual([912, 871, 440, 871]);
  expect(saves()[3]?.key).toBe(saves()[1]?.key);
});

test("No keeps none", async () => {
  await start();
  await press("Fill the letters");
  await press("Print 3 letters");
  await screen.findByRole("button", { name: "No" });
  // Printed and not kept yet: Cancel asks as the X does.
  await press("Cancel");
  await screen.findByRole("dialog");
  await press("Stay");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await press("No");
  expect(saves()).toEqual([]);
});
