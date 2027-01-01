// SPDX-License-Identifier: AGPL-3.0-or-later
// The way of one message to the API: a new one goes in one call, one that is stored is saved first, so that nobody sends what a colleague has
// changed. Nothing is sent twice: an answer that got lost is found out with the same key, and only when somebody presses Send again.
import { ApiError } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { mayHaveGone, OpenSend, saysSo } from "../../../app/open";
import type { Saved } from "../../../app/saving";
import {
  asStored,
  type Draft,
  fieldsOf,
  hasSameFiles,
  isSameText,
  isUnsent,
  type Message,
  meantAsDirect,
  type Source,
} from "./message";

type SendBody = Operations["sendEmailMessage"]["Body"];

export interface Stored {
  message: Message;
  etag: string | null;
  files: readonly Schemas["EmailAttach"][];
}

/** What it asks of the API. */
export interface Wire {
  create: (body: Operations["createEmailMessage"]["Body"]) => Promise<Saved<"createEmailMessage">>;
  update: (
    number: number,
    body: Operations["updateEmailMessage"]["Body"],
    etag: string | null,
  ) => Promise<Saved<"updateEmailMessage">>;
  attach: (number: number, files: Source[]) => Promise<Saved<"setEmailMessageAttachments">>;
  send: (body: SendBody) => Promise<Saved<"sendEmailMessage">>;
  /** What is stored now. Throws as `ask` does. */
  read: (number: number) => Promise<Stored>;
}

export type Went =
  | { is: "sent" }
  | { is: "saved" }
  /** It was tried, and the mail service didn't take it. `stored`: as it stands now, when that can be written on. */
  | { is: "failed"; reason: string; stored: Stored | null }
  /** The message is stored, and nobody knows whether it arrived. */
  | { is: "doubtful"; message: Message }
  /** No answer came. `of`: to which step. */
  | { is: "open"; of: "send" | "save" }
  /** A colleague was there first. Nothing was saved or sent. */
  | { is: "taken"; how: "changed" | "sent" | "deleted" }
  | { is: "refused"; error: unknown };

/** What belongs to a message and isn't written by anybody. */
export interface About {
  PatNum: number | null;
  AptNum?: number | null | undefined;
  MsgType: Schemas["EmailMessageSource"];
  /** It was to go as a Direct message, and that failed. A draft keeps that. */
  isMeantAsDirect?: boolean;
  /** One with pictures or HTML: the API adds it as it sends. */
  EmailAutographNum: number | null;
  /** What the markup of a formatted one (`Html`) has become. The API sends this, and keeps the markup. */
  HtmlText?: string | undefined;
  /** It goes encrypted, as a Direct message. */
  isDirect?: boolean;
  /** It is signed with the certificate of its address. */
  isSigned?: boolean;
  /** What the recipients see as From, where that isn't the draft's: a signed message and a Direct one come from the bare address. */
  fromAs?: string | undefined;
}

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : "");
/** All that makes one message another one: the autograph is no part of the text when the API adds it, and encrypted or not is a difference. */
const wordsOfAll = (draft: Draft, { EmailAutographNum, isDirect = false }: About): string =>
  JSON.stringify([draft, EmailAutographNum, isDirect]);

export class Outbox {
  readonly #wire: Wire;
  #stored: { message: Message; etag: string | null; draft: Draft } | null;
  readonly #open = new OpenSend();
  /** What may have gone, by its words: the request as it went out. */
  readonly #lost = new Map<string, SendBody>();

  constructor(wire: Wire, stored: { message: Message; etag: string | null; draft: Draft } | null) {
    this.#wire = wire;
    this.#stored = stored;
  }

  /** Whether this would be another message than the one that may have gone already: then one is asked first. */
  isAnother(draft: Draft, about: About): boolean {
    return this.#open.isAnother(wordsOfAll(draft, about));
  }

  /** No answer came to a message, and nobody knows yet what became of it. */
  get mayHaveGone(): boolean {
    return this.#lost.size > 0;
  }

  async save(draft: Draft, about: About): Promise<Went> {
    if (this.#stored) return this.#keep(draft);
    const saved = await this.#wire.create({
      ...fieldsOf(draft),
      PatNum: about.PatNum,
      ...(about.AptNum && { AptNum: about.AptNum }),
      MsgType: about.MsgType,
      SentOrReceived: "Neither",
      ...(about.isMeantAsDirect && { FailReason: meantAsDirect }),
      Attachments: [...draft.files],
    });
    if (saved.ok) return { is: "saved" };
    return mayHaveGone(saved.error) ? { is: "open", of: "save" } : { is: "refused", error: saved.error };
  }

  /** `isSure`: the question whether it shall go although it may have gone was answered with yes. */
  async send(draft: Draft, about: About, isSure = false): Promise<Went> {
    if (draft.from === null) return { is: "refused", error: new Error("No address to send from") };
    const number = this.#stored?.message.EmailMessageNum;
    if (number) {
      const kept = await this.#keep(draft);
      if (kept.is !== "saved") return kept;
    }
    const words = wordsOfAll(draft, about);
    const body: SendBody = this.#lost.get(words) ?? {
      ...(number
        ? { EmailMessageNum: number, EmailAddressNum: draft.from, FromAddress: draft.fromText }
        : {
            EmailAddressNum: draft.from,
            ...fieldsOf(draft),
            PatNum: about.PatNum,
            ...(about.AptNum && { AptNum: about.AptNum }),
            MsgType: about.MsgType,
            Attachments: [...draft.files],
          }),
      ...(about.fromAs && { FromAddress: about.fromAs }),
      ...(about.isDirect ? { Direct: true } : about.isSigned && { Sign: true }),
      // Its pictures stand in it by their names in the practice's folder, and the API puts them in.
      ...(draft.kind !== "Regular" && { HtmlType: draft.kind, AreImagesDownloaded: true }),
      ...(draft.kind === "Html" && { HtmlText: about.HtmlText ?? "" }),
      ...(about.EmailAutographNum && { EmailAutographNum: about.EmailAutographNum }),
      ...(isSure && { Confirm: ["send_in_doubt"] }),
    };
    const sent = await this.#wire.send(body);
    const isOpen = !sent.ok && mayHaveGone(sent.error);
    this.#open.went(words, sent.ok ? null : sent.error);
    if (isOpen) this.#lost.set(words, body);
    else if (sent.ok || saysSo(sent.error)) this.#lost.delete(words);
    if (!sent.ok) {
      if (isOpen) return { is: "open", of: "send" };
      if (number && codeOf(sent.error) === "not_found") return { is: "taken", how: "deleted" };
      return { is: "refused", error: sent.error };
    }
    const { data: message } = sent;
    if (message.IsSendInDoubt) return { is: "doubtful", message };
    if (message.SentOrReceived !== "SendFailed") return { is: "sent" };
    return { is: "failed", reason: message.FailReason ?? "", stored: await this.#afterFailure(message, draft) };
  }

  /** The message that didn't go is stored now. It is written on, if nobody has sent it meanwhile, with the version that it has. */
  async #afterFailure({ EmailMessageNum }: Message, draft: Draft): Promise<Stored | null> {
    if (!EmailMessageNum) return null;
    try {
      const stored = await this.#wire.read(EmailMessageNum);
      if (!isUnsent(stored.message)) {
        // What one wrote goes as a message of its own next time; the one that failed stays as it is.
        this.#stored = null;
        return null;
      }
      this.#stored = { message: stored.message, etag: stored.etag, draft: asStored(draft, stored) };
      return stored;
    } catch {
      // It can't be read now: what one wrote goes as a new message next time.
      return null;
    }
  }

  async #keep(draft: Draft): Promise<Went> {
    const stored = this.#stored;
    const number = stored?.message.EmailMessageNum;
    if (!stored || !number) return { is: "saved" };
    if (!isSameText(stored.draft, draft)) {
      const saved = await this.#wire.update(number, fieldsOf(draft), stored.etag);
      if (saved.ok) this.#stored = { ...stored, etag: saved.etag, draft: { ...draft, files: stored.draft.files } };
      else {
        const went = await this.#refusedSave(number, saved.error, draft);
        if (went) return went;
      }
    }
    if (!hasSameFiles(this.#stored?.draft ?? draft, draft)) {
      const saved = await this.#wire.attach(number, [...draft.files]);
      if (!saved.ok) return (await this.#refusedSave(number, saved.error, draft)) ?? { is: "saved" };
      try {
        const now = await this.#wire.read(number);
        this.#stored = { message: now.message, etag: now.etag, draft };
      } catch (error) {
        return { is: "refused", error };
      }
    }
    return { is: "saved" };
  }

  /** Null: it was saved all the same, by the try whose answer got lost. */
  async #refusedSave(number: number, error: unknown, draft: Draft): Promise<Went | null> {
    if (mayHaveGone(error)) return { is: "open", of: "save" };
    if (codeOf(error) === "not_found") return { is: "taken", how: "deleted" };
    const isOld = error instanceof ApiError && error.status === 412;
    if (!isOld && !["message_not_editable", "email_send_in_doubt"].includes(codeOf(error)))
      return { is: "refused", error };
    let now: Stored;
    try {
      now = await this.#wire.read(number);
    } catch (reason) {
      const isGone = reason instanceof ApiError && reason.status === 404;
      return isGone ? { is: "taken", how: "deleted" } : { is: "refused", error: reason };
    }
    if (now.message.IsSendInDoubt) return { is: "doubtful", message: now.message };
    if (!isUnsent(now.message)) return { is: "taken", how: "sent" };
    const mine = fieldsOf(draft);
    const isMine = (Object.keys(mine) as (keyof typeof mine)[]).every(
      (field) => (now.message[field] ?? (field === "HtmlType" ? "Regular" : "")) === mine[field],
    );
    if (!isMine) return { is: "taken", how: "changed" };
    this.#stored = { message: now.message, etag: now.etag, draft: asStored(draft, now) };
    return null;
  }
}
