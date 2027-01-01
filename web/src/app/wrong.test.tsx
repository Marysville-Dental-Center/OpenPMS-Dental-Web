// SPDX-License-Identifier: AGPL-3.0-or-later
// What is mistyped is never taken for empty, in a page that has given it no thought.
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Button } from "../ui/Button";
import { DateField } from "../ui/DateField";
import { AskProvider } from "../ui/Dialog";
import type { Day } from "../ui/dates";
import { MoneyField } from "../ui/MoneyField";
import { Panel } from "../ui/Panel";
import { ApartFields, ifRead } from "../ui/wrong";
import { newMemory } from "./data";
import { SidePanelProvider, useSidePanel } from "./panel";
import { useSave } from "./saving";

const sent: string[] = [];
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("fetch", async (to: string, { method }: RequestInit) => {
    sent.push(`${method} ${to.replace("/api/v1", "")}`);
    return new Response("{}", { headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** It throws the fault away, as one does who forgets it. */
function Fields() {
  const [day, setDay] = useState<Day | null>(null);
  const [limit, setLimit] = useState<number | null>(null);
  return (
    <>
      <DateField label="Since" value={day} onChange={(next) => setDay(next)} />
      <MoneyField label="Limit" value={limit} onChange={(next) => setLimit(next)} />
    </>
  );
}
function Careless() {
  const { open, close } = useSidePanel();
  const { save } = useSave("updateRepeatChargeAmounts");
  const { save: erase } = useSave("deleteRepeatCharge");
  const [said, setSaid] = useState("");
  const [shown, setShown] = useState<Day | null>(null);
  const change = async () => {
    const Body = { ProcCode: "EX003", ChargeAmt: 1, NewChargeAmt: 2, Which: "Both" } as never;
    const saved = await save({ Body });
    setSaid(saved.ok ? "done" : (saved.error as Error).message);
  };
  return (
    <>
      <Fields />
      <DateField label="List from" value={shown} onChange={ifRead(setShown)} />
      <p>{`Shown from ${shown ?? "the beginning"}`}</p>
      <Button onPress={() => void change()}>Change</Button>
      <Button onPress={() => void erase({ Path: { RepeatChargeNum: 3 } }, { etag: '"1"' })}>Delete</Button>
      <Button
        onPress={() =>
          void open(
            <Panel title="Beside" onClose={close} onSave={async () => void (await change()) === undefined}>
              <MoneyField label="Amount" value={null} onChange={() => {}} />
              <Button onPress={() => void change()}>Change from here</Button>
            </Panel>,
          )
        }
      >
        Open
      </Button>
      <p role="status">{said}</p>
    </>
  );
}
async function start(page = <Careless />, first = "Since") {
  const root = createRootRoute({
    component: () => (
      <AskProvider>
        <SidePanelProvider>
          {page}
          <Beside />
        </SidePanelProvider>
      </AskProvider>
    ),
    notFoundComponent: () => null,
  });
  const router = createRouter({ routeTree: root, history: createMemoryHistory() });
  render(
    <QueryClientProvider client={newMemory()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  await screen.findByLabelText(first);
}
const Beside = () => useSidePanel().panel;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => {
  const button = screen.getByRole("button", { name });
  button.focus();
  fireEvent.click(button);
};

test("nothing goes out while a field can't be read; it says which one, and the cursor is there", async () => {
  await start();
  type("Since", "13/45/2026");
  press("Change");
  await screen.findByText(/^Please fix data entry errors first\. Since: /);
  expect(document.activeElement).toBe(screen.getByLabelText("Since"));
  type("Since", "");
  type("Limit", "1x");
  press("Change");
  await screen.findByText(/^Please fix data entry errors first\. Limit: /);
  expect(sent).toEqual([]);
  type("Limit", "");
  press("Change");
  await screen.findByText("done");
  expect(sent).toHaveLength(1);
});

test("what names only a record goes out all the same", async () => {
  await start();
  type("Since", "13/45/2026");
  press("Delete");
  await waitFor(() => expect(sent).toEqual(["DELETE /repeatcharges/3"]));
});

test("a panel goes by its own fields: Save, and what it asks the page to save; the page's do not hold it up", async () => {
  await start();
  type("Since", "13/45/2026");
  press("Open");
  const panel = within(await screen.findByRole("complementary", { name: "Beside" }));
  type("Amount", "1x");
  fireEvent.click(panel.getByRole("button", { name: "Save" }));
  await panel.findByText(/^Please fix data entry errors first\. Amount: /);
  fireEvent.input(screen.getByLabelText("Amount"));
  expect(panel.queryByText(/^Please fix data entry errors first/)).toBeNull();
  type("Since", "");
  press("Change from here");
  await screen.findByText(/^Please fix data entry errors first\. Amount: /);
  expect(sent).toEqual([]);
});

/** Saved by itself: its hook is within its own area. */
function Card({ name }: { name: string }) {
  const { save } = useSave("updateRepeatChargeAmounts");
  const [day, setDay] = useState<Day | null>(null);
  const Body = { ProcCode: name, ChargeAmt: 1, NewChargeAmt: 2, Which: "Both" } as never;
  return (
    <>
      <DateField label={`Day of ${name}`} value={day} onChange={(next) => setDay(next)} />
      <Button onPress={() => void save({ Body })}>{`Save ${name}`}</Button>
    </>
  );
}

test("of cards that are saved by themselves, a mistyped one holds up only itself", async () => {
  await start(
    <>
      <Card name="page" />
      <ApartFields>
        <Card name="one" />
      </ApartFields>
      <ApartFields>
        <Card name="other" />
      </ApartFields>
    </>,
    "Day of one",
  );
  type("Day of one", "13/45/2026");
  press("Save one");
  press("Save other");
  await waitFor(() => expect(sent).toHaveLength(1));
  press("Save page");
  await waitFor(() => expect(sent).toHaveLength(2));
  type("Day of page", "13/45/2026");
  press("Save page");
  press("Save other");
  await waitFor(() => expect(sent).toHaveLength(3));
});

test("a list goes on by the date before, and not from the beginning", async () => {
  await start();
  type("List from", "01/02/2027");
  screen.getByText("Shown from 2027-01-02");
  type("List from", "01/99/2027");
  screen.getByText("Shown from 2027-01-02");
  type("List from", "");
  screen.getByText("Shown from the beginning");
});
