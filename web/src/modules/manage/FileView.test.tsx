// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { FileView, kindOf } from "./FileView";

test("a file is told by how it begins, and what isn't known is only kept", async () => {
  expect(kindOf(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]))).toBe("image/png");
  expect(kindOf(new TextEncoder().encode("%PDF-1.7"))).toBe("pdf");
  expect(kindOf(new TextEncoder().encode("<html>"))).toBe("other");
  const made: Blob[] = [];
  vi.spyOn(URL, "createObjectURL").mockImplementation((file) => {
    made.push(file as Blob);
    return "blob:made-up";
  });
  render(<FileView file={new Blob(["<script>"], { type: "text/html" })} name="page.png" />);
  await screen.findByText("page.png can't be shown here.");
  fireEvent.click(screen.getByRole("button", { name: "Save a copy" }));
  expect(made.map(({ type }) => type)).toEqual(["application/octet-stream"]);
});
