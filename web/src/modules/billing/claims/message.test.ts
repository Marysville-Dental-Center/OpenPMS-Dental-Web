// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { notesToSave, pagesOf, printedNote, withoutSignIn } from "./message";

const header = (name: string, password: string) =>
  `ISA*03*${name.padEnd(10)}*01*${password.padEnd(10)}*ZZ*SAMPLE         *ZZ*EXAMPLE        *270104*0905*^*00501*000000001*0*P*:~`;

test("name and password of a file are crossed out, blanks and all else stay", () => {
  const text = `${header("MYNAME", "SECRET1234")}GS*HC*SAMPLE~REF*4A*9876~REF*EA*9876~`;
  expect(header("", "")).toHaveLength(106);
  const shown = withoutSignIn(text);
  expect(shown).toContain("ISA*03*xxxxxx    *01*xxxxxxxxxx*ZZ*SAMPLE");
  expect(shown).toContain("REF*4A*xxxx~REF*EA*9876~");
  expect(shown).toHaveLength(text.length);
});

test("a file with other signs between its parts", () => {
  const text = `${header("MYNAME", "SECRET").replaceAll("*", "|").replace("~", "^")}REF|4A|98~76^REF|D9|1^`;
  expect(withoutSignIn(text)).toContain("REF|4A|xxxxx^REF|D9|1^");
});

test("a report in plain words stays as it came", () => {
  expect(withoutSignIn("VISA*payment REF*4A*12")).toBe("VISA*payment REF*4A*12");
});

test("pages and lines of a print", () => {
  expect(pagesOf("a\r\nb\fc\nd")).toEqual([
    ["a", "b"],
    ["c", "d"],
  ]);
});

const row = (EtransNum: number, Note: string) => ({ EtransNum, Note, ETag: `"${EtransNum}"`, MessageText: "" });

test("only a note that was changed is saved, with its own version", () => {
  const answer = { Etrans: row(1, "a"), Ack: row(2, "b") };
  expect(notesToSave(answer, { message: "a", ack: "b" })).toEqual([]);
  expect(notesToSave(answer, { message: "a", ack: "new" })).toEqual([{ EtransNum: 2, Note: "new", etag: '"2"' }]);
  expect(notesToSave({ Etrans: row(1, "a"), Ack: null }, { message: "", ack: "x" })).toEqual([
    { EtransNum: 1, Note: "", etag: '"1"' },
  ]);
  expect(printedNote("a")).toBe("Printeda");
});
