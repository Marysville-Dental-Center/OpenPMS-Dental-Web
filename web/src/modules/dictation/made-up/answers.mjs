// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictation for the made-up web server (dev/world.mjs): recordings that it counts and forgets, a made-up transcription after a few seconds, and drafts.
// Nothing of a sound is kept, and every text in it is invented.
import { pass, refuse, routes } from "../../../../dev/world.mjs";

export const rights = ["SpeechDictate"];
export const without = { "No Money": ["SpeechDictate"] };
export const features = [
  ["/speech/recordings", "TakesRecordings"],
  ["/speech/jobs", "SpeakingProvider"],
  ["/speech/jobs", "TemplateAnswers"],
  ["/speech/jobs", "PlaceholderKinds"],
];

const values = {
  "Speech.Enabled": true,
  "Speech.DraftsEnabled": true,
  "Speech.Ambient.Enabled": true,
  "Speech.Ambient.AppointmentTypes": [1, 2, 3],
  "Speech.Ambient.ConsentText":
    "May we record what is said today?\n\nA computer of this practice writes it out, so that your doctor can look at you and not at a screen. The recording is deleted as soon as the note is saved.",
  "Speech.Ambient.Announcement":
    "We are recording this visit, so that the note of it is right. Is everybody in the room all right with that?",
  "Speech.Ambient.ResumeLine": "We're recording again.",
  "Speech.Ambient.MaxMinutes": 60,
};
const said =
  "Exam and cleaning in one visit. The gums are calmer than in May. Up here, on three, the filling has opened a little at the front. Twenty eight we watch, no change. We do the build up and the crown on fourteen before the new year.";
const quote = (Text) => {
  const Offset = said.indexOf(Text);
  return {
    Text,
    Verified: Offset >= 0,
    Offset: Offset < 0 ? null : Offset,
    Length: Offset < 0 ? null : Text.length,
    Start: Offset < 0 ? null : Math.round(Offset / 14),
  };
};
const unit = (Text, words, more = {}) => {
  const Quotes = words ? [quote(words)] : [];
  return { Text, Quotes, Verified: Quotes.length > 0 && Quotes[0].Verified, ...more };
};

const drafts = {
  Summary: () => ({
    Note: "",
    Sentences: [
      unit("Exam and cleaning done.", "Exam and cleaning in one visit"),
      unit("Gums calmer than in May.", "The gums are calmer than in May"),
      unit("Filling on 3 has opened at the front edge.", "on three, the filling has opened a little at the front"),
      unit("Patient was shown how to clean between the back teeth.", null),
    ],
    Questions: ["Was the blood pressure taken?"],
  }),
  Template: ({ TemplatePrompts = [] }) => ({
    Fields: TemplatePrompts.slice(0, -1).map(({ Name, Options = [], Several }, Index) => ({
      Prompt: Name,
      Index,
      Value: Several ? null : (Options[0] ?? "calmer than in May"),
      Values: Several ? Options.slice(0, 2) : null,
      OptionIndexes: Several ? [0, 1].slice(0, Options.length) : Options.length > 0 ? [0] : null,
      Uncertain: Index === 1,
      Quotes: [quote("calmer than in May")],
      Verified: true,
    })),
    Questions: [],
  }),
  AmbientNote: () => ({
    Complaint: null,
    History: null,
    FindingsDiscussed: null,
    PlanDiscussed: null,
    PatientQuestions: ["Does the crown hold as long as a tooth?"],
    Sentences: [
      unit("Wants the crown on 14 before the new year.", "the crown on fourteen before the new year", {
        Section: "Complaint",
      }),
      unit("Gums calmer than in May.", "The gums are calmer than in May", { Section: "FindingsDiscussed" }),
      unit("Filling on 3 has opened at the front edge.", "on three, the filling has opened a little at the front", {
        Section: "FindingsDiscussed",
      }),
      unit("Cost after insurance was explained from the plan.", null, { Section: "PlanDiscussed" }),
      unit("Build-up and crown on 14.", "We do the build up and the crown on fourteen", { Section: "PlanDiscussed" }),
      unit("Does the crown hold as long as a tooth?", null, { Section: "PatientQuestions" }),
    ],
    Questions: ["Was the blood pressure taken?"],
  }),
};

export function begin({ patients, change }) {
  const recordings = new Map();
  const consents = new Map([
    [
      912,
      [
        {
          ConsentNum: 1,
          PatNum: 912,
          Agreed: true,
          ConsentTextVersion: 2,
          UserNum: 1,
          DateTimeRecorded: "2026-11-12T09:41:00-08:00",
        },
      ],
    ],
    [
      440,
      [
        {
          ConsentNum: 2,
          PatNum: 440,
          Agreed: false,
          ConsentTextVersion: 2,
          UserNum: 1,
          DateTimeRecorded: "2026-12-01T10:00:00-08:00",
        },
      ],
    ],
  ]);
  let last = 100;
  const number = () => ++last;
  const from = (hours) => new Date(Date.now() + hours * 3_600_000).toISOString();
  const job = (JobNum, more) => ({
    ...{ JobNum, Kind: "Note", State: "Ready", PatNum: 912, AptNum: null, ProvNum: null, AuthorUserNum: 1 },
    Place: { Window: "FormProcGroup", Field: "Note", Keys: { ProcNum: 1 } },
    ...{ AudioSeconds: 42, Attempt: 1, Transcript: said, Drafts: [], Failure: null },
    ...{ DateTimeCreated: from(-3), DateTimeExpires: from(5 * 24) },
    ...more,
  });
  const visit = { Window: "VisitRecording", Field: "Note", Keys: { AptNum: 801, DateTimeRecorded: 202612311030 } };
  const jobs = new Map(
    [
      job(41, { Kind: "Ambient", AptNum: 801, Place: visit, AudioSeconds: 842 }),
      job(42, { PatNum: patients[3].PatNum, DateTimeExpires: from(30) }),
      job(43, { PatNum: patients[5].PatNum, State: "Failed", Failure: { Reason: "lease_lapsed" }, Transcript: null }),
      job(44, { PatNum: patients[6].PatNum, State: "Failed", Failure: { Reason: "no_speech" }, Transcript: null }),
    ].map((one) => [one.JobNum, one]),
  );
  const tell = (Type, Key) => change({ Type, Resource: "speech/jobs", Key, PatNum: null });
  /** Written out after so long. */
  const transcribe = (one) =>
    setTimeout(() => {
      if (one.State !== "Waiting") return;
      Object.assign(one, { State: "Ready", Transcript: said });
      tell("speech.job.transcribed", one.JobNum);
    }, 4000).unref();
  const jobOf = (JobNum) => {
    const one = jobs.get(JobNum);
    if (!one) throw refuse(404, "not_found", "There is no such dictation.");
    return one;
  };
  const close =
    (State) =>
    ({ nums: [JobNum] }) => {
      const one = Object.assign(jobOf(JobNum), { State, Transcript: null, Drafts: [] });
      tell("speech.job.closed", JobNum);
      return one;
    };
  const recordingOf = (RecordingNum) => {
    const one = recordings.get(RecordingNum);
    if (!one) throw refuse(404, "not_found", "There is no such recording.");
    return one;
  };
  const agreed = (PatNum) => consents.get(PatNum)?.at(-1)?.Agreed === true;

  return routes({
    "GET /settings/values": ({ query }) => (query.get("Part") === "Speech" ? { Part: "Speech", Values: values } : pass),
    "GET /settings/catalog": () => ({
      Items: [
        {
          Key: "Speech.Ambient.ConsentVersion",
          Part: "Speech",
          Group: "",
          Order: 1,
          Label: "",
          Kind: "Derived",
          Type: "Integer",
          Value: 2,
        },
      ],
      Next: null,
    }),
    "GET /speech/transcriber": () => ({ State: "Ready", Problem: null, Device: "Gpu" }),
    "GET /speech/reviewassistants": () => ({ Items: [{ UserNum: 1, ProvNums: [11] }], Next: null }),
    "GET /speech/consents": ({ query }) => ({
      Items: (consents.get(Number(query.get("PatNum"))) ?? []).toReversed(),
      Next: null,
    }),
    "POST /speech/consents": ({ given, session }) => {
      if (given.ConsentTextVersion !== 2) throw refuse(409, "consent_text_changed", "The text has changed.");
      const one = {
        ConsentNum: number(),
        ...given,
        UserNum: session.user.UserNum,
        DateTimeRecorded: new Date().toISOString(),
      };
      consents.set(given.PatNum, [...(consents.get(given.PatNum) ?? []), one]);
      change({
        Type: "speech.consent.recorded",
        Resource: "speech/consents",
        Key: one.ConsentNum,
        PatNum: given.PatNum,
      });
      return one;
    },
    "POST /speech/recordings": ({ given }) => {
      const { Kind, PatNum, AptNum = null } = given;
      if (Kind === "Ambient" && !given.EveryoneAgreed) throw refuse(422, "not_everyone_agreed", "Not everyone agreed.");
      if (Kind === "Ambient" && !agreed(PatNum)) throw refuse(409, "no_consent", "There is no agreement.");
      const MaxSeconds = Kind === "Ambient" ? 3600 : 1800;
      const one = {
        ...{
          RecordingNum: number(),
          Kind,
          PatNum,
          AptNum,
          MaxSeconds,
          MaxPieceBytes: 400_000,
          NextPiece: 0,
          Seconds: 0,
        },
        ...{ DateTimeBegun: from(0), DateTimeExpires: from(2) },
      };
      recordings.set(one.RecordingNum, one);
      return one;
    },
    "PUT /speech/recordings/{}/Pieces/{}": ({ nums: [RecordingNum, piece], bytes }) => {
      const one = recordingOf(RecordingNum);
      if (piece !== one.NextPiece) return one;
      one.NextPiece += 1;
      one.Seconds += bytes / 32_000;
      return one;
    },
    "DELETE /speech/recordings/{}": ({ nums: [RecordingNum] }) => {
      recordingOf(RecordingNum);
      recordings.delete(RecordingNum);
    },
    "POST /speech/jobs": ({ given: { RecordingNum, Pieces, ...given }, session }) => {
      const one = recordingOf(RecordingNum);
      if (one.NextPiece !== Pieces) throw refuse(409, "pieces_missing", "Pieces are missing.");
      recordings.delete(RecordingNum);
      const made = job(number(), {
        ...given,
        ...{ State: "Waiting", Transcript: null, AudioSeconds: one.Seconds, AuthorUserNum: session.user.UserNum },
        ...{ DateTimeCreated: from(0), DateTimeExpires: from(7 * 24) },
      });
      jobs.set(made.JobNum, made);
      tell("speech.job.queued", made.JobNum);
      transcribe(made);
      return made;
    },
    "GET /speech/jobs": () => ({
      Items: [...jobs.values()]
        .filter(({ State }) => ["Waiting", "Transcribing", "Ready", "Failed"].includes(State))
        .map(({ Transcript: _, Drafts: __, ...one }) => one),
      Next: null,
    }),
    "GET /speech/jobs/{}": ({ nums: [JobNum] }) => jobOf(JobNum),
    "POST /speech/jobs/{}/Accept": close("Accepted"),
    "POST /speech/jobs/{}/Discard": close("Discarded"),
    "POST /speech/jobs/{}/Retry": ({ nums: [JobNum] }) => {
      const one = Object.assign(jobOf(JobNum), { State: "Waiting", Failure: null });
      tell("speech.job.queued", JobNum);
      transcribe(one);
      return one;
    },
    "POST /speech/jobs/{}/Drafts": async ({ nums: [JobNum], given: { Kind, Context } }) => {
      const one = jobOf(JobNum);
      await new Promise((done) => setTimeout(done, 800));
      const draft = {
        Kind,
        Content: drafts[Kind](Context ?? {}),
        Model: "made up",
        Redactions: 0,
        DateTimeCreated: from(0),
      };
      one.Drafts = [...one.Drafts.filter((other) => other.Kind !== Kind), draft];
      tell("speech.job.drafted", JobNum);
      return draft;
    },
  });
}
