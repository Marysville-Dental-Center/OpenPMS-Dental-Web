// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { expectNoAxeFaults } from "../../../ui/testing";
import { fieldOf } from "./paper";
import { SealantChart } from "./SealantChart";

const empty = "0;d,m,ling;d,m,ling;,,;,,;,,;,,;m,d,ling;m,d,ling;m,d,buc;m,d,buc;,,;,,;,,;,,;d,m,buc;d,m,buc";
let now = "";
function Sheet({
  value,
  FieldName = "ChartSealantTreatment",
  isLocked = false,
}: Record<string, unknown> & { value: string; FieldName?: string; isLocked?: boolean }) {
  const [FieldValue, setValue] = useState(value);
  now = FieldValue;
  const field = fieldOf({ FieldType: "ScreenChart", FieldName, FieldValue }, "7");
  return <SealantChart field={field} id="field-7" isLocked={isLocked} onChange={setValue} />;
}
const place = (name: string) => screen.getByLabelText<HTMLSelectElement>(name);

test("each place of a tooth has its own list of marks, by the name of the tooth and the surface", async () => {
  render(<Sheet value={empty} />);
  const chart = screen.getByRole("group", { name: "Sealants needed" });
  // Eight back teeth with three places each, eight with one.
  expect(within(chart).getAllByRole("combobox")).toHaveLength(32);
  expect([...place("Tooth 3, distal").options].map(({ text }) => text)).toEqual([
    "d",
    "S",
    "PS",
    "C",
    "F",
    "NFE",
    "NN",
  ]);
  expect(place("Tooth 3, distal").options[1]?.title).toBe("Sealant Needed");
  fireEvent.change(place("Tooth 3, distal"), { target: { value: "S" } });
  fireEvent.change(place("Tooth 30, buccal"), { target: { value: "C" } });
  fireEvent.change(place("Tooth 12"), { target: { value: "NN" } });
  expect(now).toBe("0;d,m,ling;S,m,ling;,,;,,;,,NN;,,;m,d,ling;m,d,ling;m,d,buc;m,d,buc;,,;,,;,,;,,;d,m,C;d,m,buc");
  fireEvent.change(place("Tooth 3, distal"), { target: { value: "" } });
  expect(now.split(";")[2]).toBe("d,m,ling");
  await expectNoAxeFaults();
});

test("the second chart says that they were placed, primary teeth have letters, and a mark that nobody knows stays", () => {
  const primary = `1;${Array.from({ length: 20 }, (_, at) => (at === 2 ? ",,X9" : ",,")).join(";")}`;
  render(<Sheet value={primary} FieldName="ChartSealantComplete" isLocked />);
  const chart = screen.getByRole("group", { name: "Sealants placed" });
  expect(within(chart).getAllByRole("combobox")).toHaveLength(20);
  expect(place("Tooth A").disabled).toBe(true);
  expect(place("Tooth A").options[1]?.title).toBe("Sealant Placed");
  expect(place("Tooth C").value).toBe("X9");
});
