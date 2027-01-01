// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { CellField } from "./CellField";

vi.mock("../../../app/panel", () => ({ useUnsaved: () => {} }));
afterEach(cleanup);

const sent: string[] = [];
/** How what is stored reaches the page: with the answer, a moment after it, or not at all. */
function Cell({ how }: { how: "with" | "after" | "never" }) {
  const [stored, setStored] = useState("1");
  return (
    <CellField
      label="Qty"
      shown={stored}
      read={() => null}
      onSave={async (typed) => {
        sent.push(typed);
        await Promise.resolve();
        if (how === "with") setStored(typed);
        if (how === "after") setTimeout(() => setStored(typed), 5);
        return true;
      }}
    />
  );
}
const field = () => screen.getByRole("textbox", { name: "Qty" }) as HTMLInputElement;
const settle = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

test.each(["with", "after"] as const)(
  "Enter and then leaving saves once, where the answer shows %s it",
  async (how) => {
    sent.length = 0;
    render(<Cell how={how} />);
    fireEvent.change(field(), { target: { value: "3" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    for (const wait of [0, 1, 10]) {
      await settle(wait);
      fireEvent.blur(field());
    }
    await settle(20);
    expect(sent).toEqual(["3"]);
    expect(field().value).toBe("3");
  },
);

test("where nothing new comes back the field shows what is stored, and Escape takes back what was typed", async () => {
  sent.length = 0;
  render(<Cell how="never" />);
  fireEvent.change(field(), { target: { value: "1.0" } });
  fireEvent.blur(field());
  await settle(10);
  expect([field().value, sent]).toEqual(["1", ["1.0"]]);
  fireEvent.change(field(), { target: { value: "7" } });
  fireEvent.keyDown(field(), { key: "Escape" });
  fireEvent.blur(field());
  expect([field().value, sent.length]).toEqual(["1", 1]);
});

test("a colleague's number shows, but not over what is being typed", () => {
  const cell = (shown: string) => <CellField label="Qty" shown={shown} read={() => null} onSave={async () => false} />;
  const { rerender } = render(cell("1"));
  rerender(cell("2"));
  expect(field().value).toBe("2");
  fireEvent.change(field(), { target: { value: "25" } });
  rerender(cell("4"));
  expect(field().value).toBe("25");
});
