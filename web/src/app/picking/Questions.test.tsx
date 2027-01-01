// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AskProvider } from "../../ui/Dialog";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import type { Asking } from "./asking";
import type { Code } from "./names";
import { type EntryEditor, entryWords, type Practice, Questions } from "./Questions";

giveSizes();
afterEach(cleanup);

const practice: Practice = {
  codes: [
    { CodeNum: 1, ProcCode: "EX001", Descript: "Sample filling", LaymanTerm: "", TreatArea: "Surf" },
    { CodeNum: 2, ProcCode: "EX009", Descript: "Deep cleaning", LaymanTerm: "", TreatArea: "Quad" },
  ] as unknown as readonly Code[],
  numbering: "universal",
  isCanada: false,
  requiresAutoCode: false,
};
const start: Asking = {
  picks: [],
  common: { ProcStatus: "TP", Priority: null, Dx: null, Prognosis: null },
  entries: [{ CodeNum: 1, ToothNum: "3", ProcStatus: "TP", Pick: 0 }],
  cards: [
    {
      lacks: [{ Entry: 0, Member: "Surf", Kind: "Surfaces", Choices: null, Suggested: null }],
      code: null,
      refusal: null,
    },
  ],
};
const show = (more: { editor?: EntryEditor } = {}) => {
  const send = vi.fn(async (_asking: Asking) => ({ kind: "entered" as const, codes: ["EX001"] }));
  const [onEntered, onClose] = [vi.fn(), vi.fn()];
  render(
    <AskProvider>
      <Questions practice={practice} what="3 fil" start={start} send={send} {...{ onEntered, onClose }} {...more} />
    </AskProvider>,
  );
  return { send, onEntered, onClose };
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

test("nothing is sent before all is answered, and then everything at once", async () => {
  const { send, onEntered, onClose } = show();
  await expectNoAxeFaults();
  press("Enter 1 Procedure");
  expect(send).not.toHaveBeenCalled();
  press("M");
  press("O");
  press("Enter 1 Procedure");
  await waitFor(() => expect(onEntered).toHaveBeenCalledWith(["EX001"], { kind: "entered", codes: ["EX001"] }));
  expect(send.mock.calls[0]?.[0].entries).toMatchObject([{ CodeNum: 1, ToothNum: "3", Surf: "MO" }]);
  expect(onClose).toHaveBeenCalledOnce();
});

test("an entry can be opened as a whole only where the page has the means for it", () => {
  show();
  expect(screen.queryByRole("button", { name: "Edit Procedure" })).toBeNull();
  cleanup();
  show({
    editor: (_entry, _asking, { onDone }) => (
      <button type="button" onClick={() => onDone({ Surf: "D" })}>
        Own fields
      </button>
    ),
  });
  press("Edit Procedure");
  press("Own fields");
  expect(screen.getByRole("heading", { name: "Sample filling 3 D, EX001" })).toBeTruthy();
});

test("in the practice's own words", () => {
  const fdi = { ...practice, numbering: "fdi" as const };
  expect(entryWords({ CodeNum: 1, ToothNum: "3", Surf: "MV" }, fdi)).toBe("Sample filling 16 MB5, EX001");
  expect(entryWords({ ProcCode: "EX009", Surf: "UR" }, fdi)).toBe("Deep cleaning UR, EX009");
});
