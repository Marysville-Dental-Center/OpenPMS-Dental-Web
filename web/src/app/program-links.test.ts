// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test, vi } from "vitest";
import { programLinks, webAddress } from "./program-links";

test("a program link is a web address only when the number is all that it wants of the patient", () => {
  const address = (Path: string, ProgName = "") => webAddress({ ProgName, Path }, 912);
  expect(address("https://example.com/p/[PatNum]")).toBe("https://example.com/p/912");
  expect(address(" www.example.com ")).toBe("http://www.example.com");
  expect(address("https://example.com/?name=[LName]")).toBeUndefined();
  expect(address("C:\\made\\up.exe")).toBeUndefined();
  expect(address("https://example.com", "SomeBridge")).toBeUndefined();
});

test("the links of one toolbar: a web address opens, a program says where it does, and what is turned off isn't there", () => {
  const item = (ProgramNum: number, ToolBar: string, ButtonText: string) => ({
    ToolButItemNum: ProgramNum,
    ProgramNum,
    ToolBar,
    ButtonText,
  });
  const program = (ProgramNum: number, Path: string, Enabled = true) => ({ ProgramNum, ProgName: "", Path, Enabled });
  const given = {
    ToolButItems: [
      item(1, "ChartModule", "Web"),
      item(2, "ChartModule", "Program"),
      item(3, "ChartModule", "Off"),
      item(4, "FamilyModule", "Elsewhere"),
    ],
    Programs: [
      program(1, "https://example.com/[PatNum]"),
      program(2, "C:\\made\\up.exe"),
      program(3, "https://example.com", false),
      program(4, "https://example.com"),
    ],
  } as unknown as Parameters<typeof programLinks>[0];
  const [web, other, ...rest] = programLinks(given, "ChartModule", 912);
  expect(rest).toEqual([]);
  expect(other).toMatchObject({ text: "Program", why: "Opens only from the Windows app" });
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  web?.onSelect();
  expect(open).toHaveBeenCalledWith("https://example.com/912", "_blank", "noopener,noreferrer");
  open.mockRestore();
});
