// SPDX-License-Identifier: AGPL-3.0-or-later
// What is sent for a visit summary, and what of the answer is still to check. Every name is invented.
import { describe, expect, test } from "vitest";
import { ownTexts, settingValue, whyNotKeepFor } from "./aftercare";
import { Medicines } from "./medicines";
import { changeOf, fill, isPatientNamed, type Names, requestOf, takeOut } from "./request";
import { blanksIn, checksOf, confirm, draftLine, read, textOf, type Written, whyNotKeep, whyNotUse } from "./text";

const names: Names = {
  patient: "Ina",
  all: ["Ines Demo", "Demo, Ines", "Ines", "Demo", "Ina"],
  doctor: "Dora Example, DDS",
  practice: "Example Dental",
  phone: "(555)555-0100",
};
const request = requestOf([
  { heading: "Notes", what: "The visit's note", from: "", text: "Ibuprofen 400 mg as needed. Ask [doctor] for more." },
  {
    heading: "Completed at the visit",
    what: "Filling",
    from: "",
    text: "December 8, 2026: EX001 Filling, tooth 3, completed",
  },
]);
const medicines = new Medicines();

describe("what is sent", () => {
  test("has no name of the patient, and the texts under their headings in their order", () => {
    expect(request.chart).toBe(
      "Patient: [patient name]\nTreating provider: [doctor]\nPractice: [practice], telephone [practice phone]\n" +
        "\nCompleted at the visit\n- December 8, 2026: EX001 Filling, tooth 3, completed\n" +
        "\nNotes\n- Ibuprofen 400 mg as needed. Ask (doctor) for more.\n",
    );
  });

  test("names are filled in afterwards, and taken out again before a text is sent once more", () => {
    const text = fill("Dear [patient name], [doctor] of [practice] saw you. Call [practice phone].", names);
    expect(text).toBe("Dear Ina, Dora Example, DDS of Example Dental saw you. Call (555)555-0100.");
    expect(takeOut(text, names)).toBe("Dear [patient name], [doctor] of [practice] saw you. Call [practice phone].");
    // A name alone can be somebody else's.
    expect(takeOut("Mrs. Demo came along with Ines Demo.", names)).toBe(
      "Mrs. [patient] came along with [patient name].",
    );
    expect(changeOf("  shorter,\n for Ina ", names)).toBe("shorter, for [patient name]");
    expect(isPatientNamed("Call us.", names)).toBe(false);
  });
});

const unit = (Text: string, at: string | null, more: object = {}) => {
  const Offset = at === null ? null : request.chart.indexOf(at);
  return {
    Text,
    Verified: at !== null,
    Quotes: at === null ? [] : [{ Text: at, Verified: true, Offset, Length: at.length, Start: null }],
    ...more,
  };
};
const made = (Paragraphs: ReturnType<typeof unit>[], isAsked = true, Questions: string[] = []): Written => {
  const Text = Paragraphs.map((one) => one.Text).join("\n\n");
  const draft = read({ Title: "", Text, Paragraphs, Questions }, request, names, isAsked);
  if (!draft) throw new Error("nothing came");
  return { ...draft, request, isOwn: false, isTicked: false, isMissing: false, confirmed: [] };
};
const whats = (written: Written) => checksOf(written, medicines).map(({ kind, what }) => `${kind}: ${what}`);

describe("what came", () => {
  const first = unit("You had a filling on tooth 3, [patient name]. It went well.", "Filling, tooth 3");

  test("sentences that rest on nothing, blanks, and medicines that aren't in the notes are to check", () => {
    const written = made([first, unit("Take ibuprofen 800 mg. Call [phone].", null)], true, ["Was it tooth 3?"]);
    expect(written.main.text).toContain("tooth 3, Ina.");
    expect(whats(written)).toEqual([
      "notFound: Take ibuprofen 800 mg.",
      "notFound: Call [phone].",
      "blank: [phone]",
      "medicine: ibuprofen",
      "medicine: 800 mg",
      "question: Was it tooth 3?",
    ]);
    const blank = checksOf(written, medicines).find((one) => one.kind === "blank");
    expect(blank?.why).toBe("A phone number was taken out before sending: write it in, or take it out");
    expect(draftLine(written, checksOf(written, medicines))).toContain("6 places are listed below to check.");
  });

  test("each is confirmed by itself, and another place is another question", () => {
    let written = made([unit("Take ibuprofen 800 mg. Then ibuprofen 800 mg again.", "Ibuprofen")]);
    for (let left = 4; left > 0; left--) {
      const [next, ...others] = checksOf(written, medicines);
      expect(others).toHaveLength(left - 1);
      if (next) written = confirm(written, next);
    }
    expect(checksOf(written, medicines)).toEqual([]);
    const marked = made([unit("It is so. It is so.", null)]);
    const [one] = checksOf(marked, medicines);
    expect(one && whats(confirm(marked, one))).toHaveLength(1);
  });

  test("a sentence that somebody changed is their own, and the others keep their marks", () => {
    const written = made([unit("One thing. Another thing.", null)]);
    const changed = { ...written, main: { ...written.main, text: "My own. Another thing." } };
    expect(whats(changed)).toEqual(["notFound: Another thing."]);
  });

  test("general aftercare stands apart, and goes out only when it was read", () => {
    const care = unit("Rinse with salt water.", null, { Aftercare: true });
    const written = made([first, care]);
    expect(written.aftercare?.text).toBe("Rinse with salt water.");
    expect(whats(written)).toEqual([]);
    expect(whyNotUse(written, [])).toContain("Read the aftercare");
    const read = { ...written, isTicked: true };
    expect(whyNotUse(read, [])).toBeUndefined();
    expect(textOf(read)).toContain("\n\nAftercare\nRinse with salt water.");
    // It was not asked for: it never gets into the text.
    const unasked = made([first, care], false);
    expect(unasked.aftercare).toBeNull();
    expect(unasked.main.text).not.toContain("Rinse");
    expect(unasked.questions).toEqual([
      "General aftercare came with the draft and was left out: it was not asked for.",
    ]);
  });

  test("with a blank or a medicine that nobody confirmed it goes nowhere", () => {
    const blank = made([unit("Call [somebody].", "Filling")]);
    expect(whyNotUse(blank, checksOf(blank, medicines))).toContain("The text still has [somebody] in it");
    const dose = made([unit("Take ibuprofen 800 mg.", "Ibuprofen")]);
    expect(whyNotUse(dose, checksOf(dose, medicines))).toContain("2 medicines, doses or times are to be confirmed");
    expect(blanksIn("one [half")).toHaveLength(1);
  });

  test("an answer with nothing in it is none", () => {
    expect(read({ Title: "", Text: " ", Paragraphs: [], Questions: [] }, request, names, true)).toBeNull();
  });
});

describe("the practice's own aftercare", () => {
  const code = (CodeNum: number) => ({ CodeNum, ProcCode: `EX${CodeNum}`, Descript: "" });
  const value = (CodeNums: number[], Text: string) => settingValue({ CodeNums, Text });

  test("those whose codes the visit all had, the one for the most codes first", () => {
    const both = value([1, 2], "For both");
    const settings: Record<string, string> = {
      ...{ VisitAftercare1: both, VisitAftercare2: both, VisitAftercare3: value([3, 9], "Not this visit") },
      VisitAftercare4: "no text of ours",
    };
    const found = ownTexts([1, 2, 3, 4].map(code), (key) => settings[key]);
    expect(found.map((one) => one.Text)).toEqual(["For both"]);
  });

  test("no medicine and no name of a patient is kept for others", () => {
    const keep = (Text: string) => {
      const written = made([unit("A filling.", "Filling"), unit(Text, null, { Aftercare: true })]);
      return whyNotKeep({ ...written, isTicked: true }, medicines, (text) => isPatientNamed(text, names));
    };
    expect(keep("Rinse with salt water.")).toBeUndefined();
    expect(keep("Take ibuprofen.")).toContain('The aftercare says "ibuprofen"');
    expect(keep("Rest, Ina.")).toContain("names the patient");
    expect(whyNotKeepFor({ CodeNums: [], Text: "Rest." })).toContain("at least one procedure");
    expect(whyNotKeepFor({ CodeNums: [1], Text: "x".repeat(4000) })).toContain("too long to keep");
  });
});
