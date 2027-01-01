// SPDX-License-Identifier: AGPL-3.0-or-later
// Code systems: the office's own file of CPT codes, and the page.
import { deflateRawSync } from "node:zlib";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../ui/testing";
import { cptFile, entriesOf, readCpt, yearOf } from "./code-systems/files";
import { openAt } from "./testing";

const words = "Made up, no copyright\r\n\r\n00000\tEXAMPLE ONE\r\n0000T\tEXAMPLE TWO  \r\n";

/** A .zip with one file, as the tools write it. */
function zipOf(name: string, text: string, method: 0 | 8 = 8): Uint8Array {
  const [title, plain] = [new TextEncoder().encode(name), new TextEncoder().encode(text)];
  const data = method === 8 ? new Uint8Array(deflateRawSync(plain)) : plain;
  const local = new Uint8Array(30 + title.length);
  const first = new DataView(local.buffer);
  first.setUint32(0, 0x04034b50, true);
  first.setUint16(26, title.length, true);
  local.set(title, 30);
  const list = new Uint8Array(46 + title.length);
  const entry = new DataView(list.buffer);
  entry.setUint32(0, 0x02014b50, true);
  entry.setUint16(10, method, true);
  entry.setUint32(20, data.length, true);
  entry.setUint16(28, title.length, true);
  list.set(title, 46);
  const end = new Uint8Array(22);
  const last = new DataView(end.buffer);
  last.setUint32(0, 0x06054b50, true);
  last.setUint16(10, 1, true);
  last.setUint32(16, local.length + data.length, true);
  return new Uint8Array([...local, ...data, ...list, ...end]);
}

const two = [
  { CptCode: "00000", Description: "EXAMPLE ONE" },
  { CptCode: "0000T", Description: "EXAMPLE TWO" },
];

test("the codes of a file are its lines with five characters and words behind them", () => {
  expect(readCpt(words)).toEqual(two);
  expect(readCpt("0000\tshort\n000000 long")).toEqual([]);
});

test("the file as it comes, packed or not, or its text alone", async () => {
  expect(await cptFile(zipOf("CPT/MEDU.txt.txt", words))).toEqual(two);
  expect(await cptFile(zipOf("medu.txt", words, 0))).toEqual(two);
  expect(await cptFile(new TextEncoder().encode(words))).toEqual(two);
  expect(await cptFile(zipOf("LONGULT.txt", words))).toBe("MEDU.txt file not found in zip archive.");
  expect(await cptFile(new TextEncoder().encode("PK but no archive"))).toMatch(/not found/);
  expect(await cptFile(new TextEncoder().encode("nothing"))).toMatch(/no CPT codes/);
  expect(entriesOf(new Uint8Array(5))).toBeNull();
});

test("the year in the name of a file", () => {
  expect(yearOf("dl513217.zip")).toBe("2017");
  expect(yearOf("CPT 2026 data files.zip")).toBe("2026");
  expect(yearOf("codes.zip")).toBe("");
});

test("how many codes there are, a search in one system, and an import that wants the year", async () => {
  const { last } = openAt("/lists/code-systems", { has: ["Setup"] });
  expect(await screen.findByText("Example high blood pressure")).toBeTruthy();
  expect(screen.getAllByText("Not loaded").length).toBeGreaterThan(0);
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("button", { name: "RxNorm" }));
  fireEvent.change(screen.getByLabelText("Search"), { target: { value: "testamol" } });
  await waitFor(() => expect(last("GET /api/v1/rxnorms")?.query).toMatchObject({ Search: "testamol" }));
  expect(await screen.findByText("900007")).toBeTruthy();
  await waitFor(() => expect(screen.queryByText("900001")).toBeNull());

  fireEvent.click(screen.getByRole("button", { name: "Import CPT codes..." }));
  const input = await screen.findByLabelText("The file of CPT codes");
  fireEvent.change(input, { target: { files: [new File([words], "medu.txt")] } });
  expect(await screen.findByText("medu.txt: 2 codes")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Import" }));
  expect(await screen.findByText(/year must be specified/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText(/What year/), { target: { value: "2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Import" }));
  await waitFor(() => expect(last("POST /api/v1/cpts/Import")?.body).toEqual({ Version: "2026", Rows: two }));
  expect(await screen.findByText(/2 codes are new/)).toBeTruthy();
});
