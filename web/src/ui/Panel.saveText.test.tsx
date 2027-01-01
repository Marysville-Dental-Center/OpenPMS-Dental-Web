// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AskProvider } from "./Dialog";
import { Panel } from "./Panel";

afterEach(cleanup);
const show = (more: Partial<Parameters<typeof Panel>[0]>) => {
  const onSave = vi.fn(() => Promise.resolve(false));
  render(
    <AskProvider>
      <Panel title="Made-up" onClose={() => {}} onSave={onSave} {...more}>
        <p>Something</p>
      </Panel>
    </AskProvider>,
  );
  return onSave;
};

test("the button of a panel says Save, and Saving meanwhile", () => {
  show({});
  expect(screen.getByRole("button", { name: "Save" }).textContent).toBe("Save");
  cleanup();
  show({ isSaving: true });
  expect(screen.getByRole("button", { name: "Saving" })).toBeTruthy();
});

test("or what it is given in place of that, and saves as before", () => {
  const onSave = show({ saveText: "Book for Rosa Example" });
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Book for Rosa Example" }));
  expect(onSave).toHaveBeenCalledTimes(1);
  cleanup();
  show({ saveText: "Book for Rosa Example", isSaving: true });
  expect(screen.getByRole("button", { name: "Saving" })).toBeTruthy();
});
