// SPDX-License-Identifier: AGPL-3.0-or-later
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PdfViewer } from "./PdfViewer";

const made: Blob[] = [];
const freed: string[] = [];
beforeEach(() => {
  made.length = 0;
  freed.length = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => `blob:made-up/${made.push(file as Blob)}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((address) => void freed.push(address));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
// What the server calls it doesn't count.
const pdf = () => new Blob(["%PDF-1.7 made up"], { type: "text/html" });
const frame = () => screen.getByTitle("Signed plan") as HTMLIFrameElement;
const shown = async () => {
  await waitFor(() => expect(frame()).toBeTruthy());
  return frame().getAttribute("src");
};

test("the file shows as a PDF in the browser's viewer, in two sizes, and is let go afterwards", async () => {
  const { rerender, unmount } = render(<PdfViewer title="Signed plan" file={pdf()} />);
  expect(await shown()).toBe("blob:made-up/1#toolbar=0&view=Fit");
  expect(made[0]?.type).toBe("application/pdf");
  fireEvent.click(screen.getByRole("radio", { name: "100%" }));
  expect(await shown()).toBe("blob:made-up/1#toolbar=0&zoom=100");
  expect(made).toHaveLength(1);
  // Who may neither print nor keep it sees no button for it.
  expect(screen.queryByRole("button")).toBeNull();
  rerender(<PdfViewer title="Signed plan" file={pdf()} />);
  await waitFor(() => expect(frame().getAttribute("src")).toContain("made-up/2"));
  expect(freed).toEqual(["blob:made-up/1"]);
  unmount();
  expect(freed).toEqual(["blob:made-up/1", "blob:made-up/2"]);
});

test("print and save, as far as somebody may", async () => {
  const onPrint = vi.fn();
  const onSave = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  render(
    <PdfViewer
      title="Signed plan"
      file={pdf()}
      print={{ onPrint }}
      save={{ name: "TreatmentPlan.pdf", onSave, needs: "Image Export" }}
    />,
  );
  await shown();
  const print = vi.fn();
  vi.spyOn(frame(), "contentWindow", "get").mockReturnValue({ focus: () => {}, print } as unknown as Window);
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
  expect(onPrint).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));
  expect(click).not.toHaveBeenCalled();
  expect(screen.getByText('You need the permission "Image Export".')).toBeTruthy();
  cleanup();
  render(<PdfViewer title="Signed plan" file={pdf()} save={{ name: "TreatmentPlan.pdf", onSave }} />);
  await shown();
  fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));
  expect(click).toHaveBeenCalledOnce();
  expect(onSave).toHaveBeenCalledOnce();
});

test("what is no PDF isn't shown, whatever it calls itself", async () => {
  render(<PdfViewer title="Signed plan" file={new Blob(["<script>"], { type: "application/pdf" })} />);
  await screen.findByText("This file can't be shown here");
  expect(screen.queryByTitle("Signed plan")).toBeNull();
  expect(made).toEqual([]);
});
