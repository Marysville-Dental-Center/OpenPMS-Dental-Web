// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { boxWords, patientsEmptyBox, type SignatureBox } from "./whose";

/** "+" before a label: it is signed. The first has the key "1". */
const boxes = (...labels: string[]): readonly SignatureBox[] =>
  labels.map((label, at) => ({
    key: String(at + 1),
    label: label.replace(/^\+/, ""),
    isSigned: label.startsWith("+"),
    isOfPractice: false,
  }));
const asked = (...labels: string[]) => patientsEmptyBox(boxes(...labels));

test("an escort's signature never counts as the patient's, and an empty box of theirs isn't missing", () => {
  expect(asked("+Escort's signature", "Patient's signature")).toBe("2");
  expect(asked("+Signature of escort for the patient", "Signature")).toBe("2");
  expect(asked("Escort's signature", "+Patient's signature")).toBeNull();
  expect(asked("Witness", "+Signature")).toBeNull();
  // Nobody is asked for a signature where there is only somebody else's box.
  expect(asked("Escort's signature")).toBeNull();
});

test("a box for a later visit isn't asked for today", () => {
  expect(asked("+Patient's signature", "Patient's signature at try-in")).toBeNull();
  expect(asked("Patient's signature at try-in", "Patient's signature")).toBe("2");
  expect(asked("+Signature", "Second visit: signature")).toBeNull();
});

test("a parent or guardian signs for the patient", () => {
  expect(asked("Patient", "+Parent or guardian")).toBeNull();
  expect(asked("Patient", "Parent or guardian")).toBe("1");
});

test("the practice's boxes aren't the patient's, by their kind or by their label", () => {
  expect(asked("Doctor's signature", "+Patient's signature")).toBeNull();
  expect(asked("+Doctor's signature", "Patient's signature")).toBe("2");
  expect(patientsEmptyBox([{ key: "1", label: "Signature", isSigned: false, isOfPractice: true }])).toBeNull();
});

test("where no label says whose they are, one of them is enough, and the staff reads which", () => {
  expect(asked("Signature", "Signature")).toBe("1");
  expect(asked("+Signature", "Signature")).toBeNull();
  expect(boxWords(boxes("+Signature", "Signature"))).toBe("Signed: Signature (box 1). Empty: Signature (box 2).");
  // One that names the patient goes before one that says nothing.
  expect(asked("+Signature", "Patient's signature")).toBe("2");
});

test("the words name each box, and nothing is said when none is empty", () => {
  expect(boxWords(boxes("Escort", "+Patient"))).toBe("Signed: Patient. Empty: Escort.");
  expect(boxWords(boxes("Patient"))).toBe("Empty: Patient.");
  expect(boxWords(boxes("+Patient"))).toBe("");
  expect(boxWords([])).toBe("");
});
