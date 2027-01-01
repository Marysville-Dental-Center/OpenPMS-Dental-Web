// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { bookOf, read } from "../autoNotes";
import {
  filledOf,
  gapText,
  marked,
  promptsOf,
  respan,
  sectionsOf,
  sectionText,
  summaryOf,
  visitText,
  whyNotAdd,
  withGaps,
  withRight,
  withState,
  withText,
  withUnmarkedTicked,
} from "./draft";
import {
  acceptedOf,
  deletedWords,
  failureOf,
  fitted,
  isMine,
  notePlace,
  placeKey,
  plain,
  stateWords,
  whereOf,
} from "./jobs";
import { canOf, settingsOf, whyNotVisit } from "./settings";

const quote = (Offset: number, Length: number) => ({ Text: "", Verified: true, Offset, Length, Start: 6 });
const draft = (Kind: string, Content: object) =>
  ({ Kind, Content, Model: "", Redactions: 0, DateTimeCreated: "" }) as never;

test("a sentence that wasn't found, or from which something was taken out, is marked", () => {
  const sentences = summaryOf(
    draft("Summary", {
      Note: "",
      Questions: [],
      Sentences: [
        { Text: "Exam done.", Verified: true, Quotes: [quote(0, 4)] },
        { Text: "Filling on 3 opened.", Verified: false },
        { Text: "Call [patient] tomorrow.", Verified: true },
        { Text: '[Prompt:"Shade"]', Verified: true },
      ],
    }),
  );
  expect(sentences.map(({ mark }) => mark)).toEqual([null, "notFound", "takenOut"]);
  expect(sentences[0]?.quotes).toEqual([{ at: 0, length: 4, start: 6 }]);
  expect(summaryOf(draft("Summary", { Note: "All of it.", Questions: [] }))).toEqual([
    { text: "All of it.", mark: "notFound", quotes: [] },
  ]);
  // A sentence that somebody changed is their own; the others keep what they have.
  const now = respan(sentences, "Exam done. Filling on 4 opened. Call [patient] tomorrow.");
  expect(now.map(({ text, mark }) => [text, mark])).toEqual([
    ["Exam done.", null],
    ["Filling on 4 opened.", null],
    ["Call [patient] tomorrow.", "takenOut"],
  ]);
});

const book = bookOf([], [
  { Descript: "Shade", ControlType: "OneResponse", ControlLabel: "", ControlOptions: "A1\nA2" },
  { Descript: "Parts", ControlType: "MultiResponse", ControlLabel: "", ControlOptions: "left\nright" },
  { Descript: "Words", ControlType: "Text", ControlLabel: "", ControlOptions: "" },
] as never);

test("a template takes the practice's own responses by their places, and a blank nobody spoke about stays", () => {
  const pieces = read('[Prompt:"Shade"], [Prompt:"Parts"]. [Prompt:"Words"] [Prompt:"Shade"]', "0", book, null);
  expect(promptsOf(pieces)).toEqual([
    { Name: "Shade", Options: ["A1", "A2"], Several: false },
    { Name: "Parts", Options: ["left", "right"], Several: true },
    { Name: "Words" },
    { Name: "Shade", Options: ["A1", "A2"], Several: false },
  ]);
  const filled = filledOf(
    draft("Template", {
      Questions: [],
      Fields: [
        { Prompt: "Shade", Index: 0, Value: "[patient]2", OptionIndexes: [1], Uncertain: true },
        { Prompt: "Parts", Index: 1, Value: null, Values: ["left", "right"], OptionIndexes: [0, 1], Verified: true },
        { Prompt: "Words", Index: 2, Value: "no pain", Uncertain: false, Verified: false },
        { Prompt: "Shade", Index: 3, Value: "B9", OptionIndexes: [], Uncertain: false },
      ],
    }),
    pieces,
    book,
  );
  expect(filled.text).toBe('A2, left, right. no pain [Prompt:"Shade"]');
  expect(filled.marks.map(({ mark }) => mark)).toEqual(["uncertain", null, "notFound"]);
  expect(filled.unclear).toEqual(["Shade: what was said about it was not clear, so it was left open."]);
});

const visit = draft("AmbientNote", {
  ...{ Complaint: "Wants the crown.", History: null, FindingsDiscussed: null, PlanDiscussed: "Crown.", Questions: [] },
  PatientQuestions: ["Does it hurt?", "How long?"],
  Sentences: [
    { Section: "Complaint", Text: "Wants the crown.", Verified: true },
    { Section: "PlanDiscussed", Text: "Crown on 14.", Verified: false },
    { Section: "PlanDiscussed", Text: "Fillings after that.", Verified: true },
  ],
});

test("a visit's note goes in only when each section is ticked or left out", () => {
  let sections = sectionsOf(visit);
  expect(sections.map(({ heading }) => heading)).toEqual(["Chief complaint", "Plan discussed", "Patient's questions"]);
  expect(whyNotAdd(sections)).toContain("3 sections are not ticked yet");
  sections = withUnmarkedTicked(sections);
  expect(sections.map(({ state }) => state)).toEqual(["ticked", "open", "open"]);
  sections = withState(sections, "PatientQuestions", "leftOut");
  expect(whyNotAdd(sections)).toContain("1 section is not ticked yet");
  expect(visitText(sections, "Fran Dummy")).toBeNull();
  const [mark] = marked(sections[1] as never);
  sections = withRight(sections, "PlanDiscussed", mark as never);
  sections = withState(sections, "PlanDiscussed", "ticked");
  expect(visitText(sections, " Fran  Dummy ")).toBe(
    "Chief complaint:\nWants the crown.\nPlan discussed:\nCrown on 14. Fillings after that.\n" +
      "Written from a recorded conversation, reviewed by Fran Dummy",
  );
  // Changed, it has to be looked at again.
  sections = withText(sections, "Complaint", "Wants a filling.");
  expect(sections[0]).toMatchObject({ state: "open", sentences: [{ text: "Wants a filling.", mark: null }] });
  sections = sections.map((one) => ({ ...one, state: "leftOut" as const }));
  expect(whyNotAdd(sections)).toBe("No section is kept, so there is nothing to add.");
  expect(sectionText(sectionsOf(visit)[2] as never)).toBe("Does it hurt?\nHow long?");
});

test("the words go in with the space that they need, and nothing that is no text", () => {
  expect(fitted("Exam.", 5, "No pain.")).toBe(" No pain.");
  expect(fitted("Exam (", 6, "no pain")).toBe("no pain");
  expect(fitted("Exam.", 4, "done")).toBe(" done");
  expect(fitted("Exam.", 5, "One.\nTwo.")).toBe("\nOne.\nTwo.");
  expect(fitted("", 0, " \u0007 ")).toBe("");
  expect(plain("a\tb\r\nc\u0000")).toBe("a b\nc");
});

test("a dictation is done when half of its words are in the saved note, beside what stood there", () => {
  const insert = { JobNum: 7, DraftKind: null, text: 'Filling on three opened [Prompt:"Shade"]' };
  expect(acceptedOf([insert], "Exam.", "Exam. Filling on three was opened")).toEqual([insert]);
  expect(acceptedOf([insert], "Exam.", "Exam.")).toEqual([]);
  // The same words that stood there before are not the dictation's.
  expect(acceptedOf([insert], "Filling on three opened", "Filling on three opened")).toEqual([]);
});

test("where a job goes, where it is, and whose it is", () => {
  const place = notePlace("GroupNote", 7);
  expect(place).toEqual({ Window: "FormProcGroup", Field: "Note", Keys: { ProcNum: 7 } });
  expect(placeKey(912, place)).toBe(placeKey(912, { Keys: { ProcNum: 7 }, Field: "Note", Window: "FormProcGroup" }));
  expect(placeKey(912, place)).not.toBe(placeKey(913, place));
  expect([whereOf({ Kind: "Note", Place: place }), whereOf({ Kind: "Ambient", Place: { Window: "X" } })]).toEqual([
    "Group note",
    "Recorded visit",
  ]);
  expect(whereOf({ Kind: "Note", Place: { Window: "Unheard" } })).toBe("Dictation");
  expect(stateWords({ State: "Failed", Failure: { Reason: "no_speech" } })).toBe("Nothing was heard in the recording.");
  expect(failureOf("something new")).toMatchObject({ canRetry: true });
  const now = Date.parse("2026-12-31T12:00:00Z");
  const day = (moment: string) => moment.slice(0, 10);
  expect(deletedWords({ DateTimeExpires: "2027-01-01T12:00:00Z" }, now, day)).toContain("if not reviewed");
  expect(deletedWords({ DateTimeExpires: "2027-01-06T12:00:00Z" }, now, day)).toBe("");
  expect([isMine({ AuthorUserNum: 1 }, 1, null), isMine({ AuthorUserNum: 2, ProvNum: 9 }, 1, 9)]).toEqual([true, true]);
  expect(isMine({ AuthorUserNum: 2, ProvNum: null }, 1, null)).toBe(false);
});

test("what the practice has set, and why a visit can't be recorded", () => {
  const values = {
    "Speech.Enabled": true,
    "Speech.DraftsEnabled": true,
    "Speech.Ambient.Enabled": true,
    "Speech.Ambient.AppointmentTypes": [3],
    "Speech.Ambient.ConsentText": " May we record? ",
    "Speech.Ambient.Announcement": "We record this.",
    "Speech.Ambient.MaxMinutes": 900,
  };
  const { visits, isOn } = settingsOf(values, 2);
  expect(isOn).toBe(true);
  expect(visits).toMatchObject({ consentText: "May we record?", consentVersion: 2, maxMinutes: 60, agreeSeconds: 120 });
  expect(settingsOf({}, 0).visits).toMatchObject({ isOn: false, consentVersion: null });
  const today = { AptNum: 1, PatNum: 2, AppointmentTypeNum: 3, AptStatus: "Scheduled", isToday: true };
  const why = (more: object, drafts = true, apt: typeof today | null = today) =>
    whyNotVisit({ ...visits, ...more }, drafts, apt);
  expect(why({})).toBeNull();
  expect(why({ isOn: false })).toContain("turned off");
  expect(why({ consentText: "" })).toContain("consent text");
  expect(why({ announcement: "" })).toContain("read aloud");
  expect(why({}, false)).toContain("no note could be written");
  expect(why({}, true, null)).toContain("today's scheduled");
  expect(why({}, true, { ...today, AppointmentTypeNum: 4 })).toContain("type of appointment");
  expect(why({}, true, { ...today, AptStatus: "Complete" })).toContain("set complete");
  expect(canOf([])).toEqual({
    record: false,
    speaker: false,
    template: false,
    kinds: false,
    aftercare: false,
    change: false,
  });
});

test("where a recording was interrupted its words say so, by the service's times; without them they stay as they are", () => {
  const Transcript = "The filling is open. We do a crown. See you in May.";
  const Segments = [
    { Text: "The filling is open.", Start: 0, End: 3 },
    { Text: " We do a crown.", Start: 20.2, End: 23 },
    { Text: " See you in May.", Start: 24, End: 27 },
  ];
  expect(withGaps({ Transcript, Segments }, [20])).toBe(
    `The filling is open. ${gapText} We do a crown. See you in May.`,
  );
  expect(withGaps({ Transcript, Segments }, [30])).toBe(`${Transcript} ${gapText}`);
  expect(withGaps({ Transcript, Segments }, [])).toBe(Transcript);
  expect(withGaps({ Transcript, Segments: null }, [20])).toBe(Transcript);
});
