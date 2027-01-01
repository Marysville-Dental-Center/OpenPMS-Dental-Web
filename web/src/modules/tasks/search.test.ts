// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { marked, nothingSought, searchBody, searchFault, taskOnClipboard, wordsIn } from "./search";

test("what the API is asked", () => {
  expect(searchBody(nothingSought)).toEqual({
    IncludeDone: true,
    IncludeNotes: true,
    IncludeAttachments: false,
    Offset: 0,
    Limit: 50,
  });
  expect(
    searchBody(
      {
        ...nothingSought,
        including: " crown ",
        numbers: "12, 15,",
        user: 2,
        createdFrom: "2027-01-01",
        isLimited: false,
      },
      1000,
    ),
  ).toMatchObject({
    Including: "crown",
    TaskNums: [12, 15],
    UserNum: 2,
    DateCreatedStart: "2027-01-01",
    Offset: 1000,
    Limit: 1000,
  });
  expect(searchFault({ numbers: "12, x" })).toBe("Invalid Task Num format.");
  expect(searchFault({ numbers: "" })).toBeNull();
});

test("the words that were found", () => {
  expect(wordsIn('crown "new shade" (a')).toEqual(["crown", "new shade", "(a"]);
  const pieces = marked("The Crown in a new shade (a)", 'crown "new shade" (a');
  expect(pieces.filter(({ isFound }) => isFound).map(({ text }) => text)).toEqual(["Crown", "new shade", "(a"]);
  expect(pieces.map(({ text }) => text).join("")).toBe("The Crown in a new shade (a)");
  expect(marked("Nothing", "")).toEqual([{ at: 0, text: "Nothing", isFound: false }]);
});

test("a task's number on the clipboard", () => {
  expect(taskOnClipboard("TaskNum:88")).toBe(88);
  expect(taskOnClipboard("call 88")).toBeNull();
});
