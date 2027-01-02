// SPDX-License-Identifier: AGPL-3.0-or-later
// The way of a message to the API, step by step: what is sent when, and what becomes of an answer that got lost.
import { beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../../../api/client";
import { asStored, type Draft, emptyDraft, type Message } from "./message";
import { type About, Outbox, type Stored, type Wire } from "./outbox";

const no = (code: string, status: number) => ({
  ok: false as const,
  error: new ApiError({ type: "", title: "No", status, code }, null),
});
const lost = no("save_in_doubt", 0);
const yes = <T>(data: T, etag = "2") => ({ ok: true as const, data, etag });
const draft: Draft = {
  ...emptyDraft,
  from: 1,
  fromText: "office@example.com",
  to: ["ines@example.com"],
  subject: "Hello",
  text: "One\nTwo",
};
const about: About = { PatNum: 912, MsgType: "Manual", EmailAutographNum: null };
const row: Message = {
  EmailMessageNum: 5,
  SentOrReceived: "Neither",
  HtmlType: "Regular",
  FromAddress: "office@example.com",
  ToAddress: "ines@example.com",
  CcAddress: "",
  BccAddress: "",
  Subject: "Hello",
  BodyText: "One\r\nTwo",
};
let wire: { [Name in keyof Wire]: ReturnType<typeof vi.fn<Wire[Name]>> };
const old = () => new Outbox(wire, { message: row, etag: "1", draft });
const now = (message: Message): Stored => ({ message: { ...row, ...message }, etag: "3", files: [] });

beforeEach(() => {
  wire = {
    create: vi.fn<Wire["create"]>(async () => yes(row)),
    update: vi.fn<Wire["update"]>(async () => yes(row)),
    attach: vi.fn<Wire["attach"]>(async () => yes(row)),
    send: vi.fn<Wire["send"]>(async () => yes({ ...row, SentOrReceived: "Sent" })),
    read: vi.fn<Wire["read"]>(async () => now({})),
  };
});

test("a new one goes in one call, plain and with all that belongs to it", async () => {
  const outbox = new Outbox(wire, null);
  const files = [{ DisplayedFileName: "card.jpg", DocNum: 8101 }];
  expect(await outbox.send({ ...draft, files }, about)).toEqual({ is: "sent" });
  expect(wire.create).not.toHaveBeenCalled();
  expect(wire.send.mock.calls).toEqual([
    [
      {
        EmailAddressNum: 1,
        FromAddress: "office@example.com",
        ToAddress: "ines@example.com",
        CcAddress: "",
        BccAddress: "",
        Subject: "Hello",
        BodyText: "One\r\nTwo",
        HtmlType: "Regular",
        PatNum: 912,
        MsgType: "Manual",
        Attachments: files,
      },
    ],
  ]);
});

test("no answer: the same once more is the same, anything else is another message", async () => {
  const outbox = new Outbox(wire, null);
  wire.send.mockResolvedValueOnce(lost);
  expect(await outbox.send(draft, about)).toEqual({ is: "open", of: "send" });
  expect(outbox.isAnother(draft, about)).toBe(false);
  expect(outbox.isAnother({ ...draft, text: "Other" }, about)).toBe(true);
  // A no to the other one says nothing about the first.
  wire.send.mockResolvedValueOnce(no("invalid_address", 422));
  await outbox.send({ ...draft, text: "Other" }, about);
  expect(outbox.isAnother({ ...draft, text: "Third" }, about)).toBe(true);
  // The first one again still has its key.
  expect(outbox.isAnother(draft, about)).toBe(false);
});

test("no answer, and the same once more: then it is known", async () => {
  const outbox = new Outbox(wire, null);
  wire.send.mockResolvedValueOnce(lost);
  await outbox.send(draft, about);
  expect(await outbox.send(draft, about)).toEqual({ is: "sent" });
  expect(wire.send.mock.calls[1]).toEqual(wire.send.mock.calls[0]);
  expect(outbox.isAnother({ ...draft, text: "Other" }, about)).toBe(false);
});

test("one that was sent again after a question goes as it was when its answer is lost too", async () => {
  const outbox = old();
  wire.send.mockResolvedValueOnce(no("confirm_required", 409));
  await outbox.send(draft, about);
  expect(outbox.mayHaveGone).toBe(false);
  wire.send.mockResolvedValueOnce(lost);
  expect(await outbox.send(draft, about, true)).toEqual({ is: "open", of: "send" });
  // The sign-in has ended: of the one before that says nothing.
  wire.send.mockResolvedValueOnce(no("session_ended", 401));
  await outbox.send(draft, about);
  expect(outbox.mayHaveGone).toBe(true);
  expect(await outbox.send(draft, about)).toEqual({ is: "sent" });
  const [, second, third, fourth] = wire.send.mock.calls;
  expect(second?.[0].Confirm).toEqual(["send_in_doubt"]);
  expect([third, fourth]).toEqual([second, second]);
  expect(outbox.mayHaveGone).toBe(false);
});

test("another autograph that the API adds makes another message", async () => {
  const outbox = new Outbox(wire, null);
  wire.send.mockResolvedValueOnce(lost);
  await outbox.send(draft, { ...about, EmailAutographNum: 2 });
  expect(outbox.isAnother(draft, { ...about, EmailAutographNum: 2 })).toBe(false);
  expect(outbox.isAnother(draft, about)).toBe(true);
});

test("without a way to the server it certainly didn't go", async () => {
  const outbox = new Outbox(wire, null);
  wire.send.mockResolvedValueOnce(no("api_unreachable", 503));
  expect((await outbox.send(draft, about)).is).toBe("refused");
  expect(outbox.isAnother({ ...draft, text: "Other" }, about)).toBe(false);
  wire.send.mockResolvedValueOnce(no("internal", 500));
  expect((await outbox.send(draft, about)).is).toBe("open");
});

test("a draft is saved with its version first, and then sent by its number", async () => {
  const outbox = old();
  expect(await outbox.send({ ...draft, subject: "New" }, about)).toEqual({ is: "sent" });
  expect(wire.update.mock.calls.map(([number, body, etag]) => [number, body.Subject, etag])).toEqual([[5, "New", "1"]]);
  expect(wire.send.mock.calls).toEqual([
    [{ EmailMessageNum: 5, EmailAddressNum: 1, FromAddress: "office@example.com" }],
  ]);
  const untouched = old();
  await untouched.send(draft, about);
  expect(wire.update).toHaveBeenCalledTimes(1);
});

test("a colleague was there first: nothing is sent", async () => {
  const next = { ...draft, subject: "Mine" };
  wire.update.mockResolvedValue(no("precondition_failed", 412));
  wire.read.mockResolvedValueOnce(now({ Subject: "Theirs" }));
  expect(await old().send(next, about)).toEqual({ is: "taken", how: "changed" });
  wire.read.mockResolvedValueOnce(now({ SentOrReceived: "Sent" }));
  expect(await old().send(next, about)).toEqual({ is: "taken", how: "sent" });
  wire.read.mockRejectedValueOnce(no("not_found", 404).error);
  expect(await old().send(next, about)).toEqual({ is: "taken", how: "deleted" });
  expect(wire.send).not.toHaveBeenCalled();
  // It was one's own save, whose answer got lost.
  wire.read.mockResolvedValueOnce(now({ Subject: "Mine" }));
  expect(await old().send(next, about)).toEqual({ is: "sent" });
});

test("it may have gone: that is another matter than a failure", async () => {
  wire.send.mockResolvedValueOnce(yes({ ...row, SentOrReceived: "SendFailed", IsSendInDoubt: true }));
  expect((await new Outbox(wire, null).send(draft, about)).is).toBe("doubtful");
  expect(wire.read).not.toHaveBeenCalled();
});

test("one that failed is stored: the next try is the same message, corrected", async () => {
  const outbox = new Outbox(wire, null);
  wire.send.mockResolvedValueOnce(yes({ ...row, SentOrReceived: "SendFailed", FailReason: "No such address" }));
  wire.read.mockResolvedValueOnce(now({ SentOrReceived: "SendFailed" }));
  expect(await outbox.send(draft, about)).toMatchObject({ is: "failed", reason: "No such address" });
  await outbox.send({ ...draft, to: ["jay@example.com"] }, about);
  expect(wire.update.mock.calls[0]?.[0]).toBe(5);
  expect(wire.update.mock.calls[0]?.[2]).toBe("3");
  expect(wire.send.mock.calls[1]?.[0].EmailMessageNum).toBe(5);
});

test("one that failed and is formatted now goes on as the formatted one, without its autograph a second time", async () => {
  const outbox = new Outbox(wire, null);
  wire.send.mockResolvedValueOnce(yes({ ...row, SentOrReceived: "SendFailed" }));
  wire.read.mockResolvedValueOnce(
    now({ SentOrReceived: "SendFailed", HtmlType: "Html", BodyText: "One\r\n<b>Us</b>" }),
  );
  const went = await outbox.send(draft, { ...about, EmailAutographNum: 2 });
  if (went.is !== "failed" || !went.stored) throw new Error("It is stored, and can be written on");
  const next = asStored(draft, went.stored);
  expect(next).toMatchObject({ kind: "Html", text: "One\n<b>Us</b>" });
  await outbox.send(next, { ...about, HtmlText: "<body></body>" });
  expect(wire.update).not.toHaveBeenCalled();
  expect(wire.send.mock.calls[1]?.[0]).toEqual({
    EmailMessageNum: 5,
    EmailAddressNum: draft.from,
    FromAddress: draft.fromText,
    HtmlType: "Html",
    HtmlText: "<body></body>",
    AreImagesDownloaded: true,
  });
});

test("attachments of a draft are saved by themselves, and the version read again", async () => {
  const files = [{ DisplayedFileName: "a.pdf", ActualFileName: "a/1.pdf" }];
  expect(await old().save({ ...draft, files }, about)).toEqual({ is: "saved" });
  expect(wire.update).not.toHaveBeenCalled();
  expect(wire.attach.mock.calls).toEqual([[5, files]]);
  expect(wire.read).toHaveBeenCalledTimes(1);
});
