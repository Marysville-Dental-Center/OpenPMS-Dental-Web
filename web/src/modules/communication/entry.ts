// SPDX-License-Identifier: AGPL-3.0-or-later
// One commlog on its way to the API: added once, by itself while one writes or by Save, and then changed (the Windows app's
// CommlogWindowSave). One request after the other, so that none overtakes the one before it.
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { changedElsewhere } from "../../app/begun";
import { isInDoubt, type Saved } from "../../app/saving";
import { isSameVersion } from "../../app/version";
import { type Commlog, changeBody, type Draft, type Drawn, draftOf, isSame, newBody, type Zone } from "./draft";

export interface Wire {
  create: (body: Schemas["CommlogNew"]) => Promise<Saved<"createCommlog">>;
  update: (number: number, body: Schemas["CommlogChange"], etag: string | null) => Promise<Saved<"updateCommlog">>;
  remove: (
    number: number,
    reason: "Deleted" | "AutosaveDiscarded",
    etag: string | null,
  ) => Promise<Saved<"deleteCommlog">>;
  /** As it is now. Throws. */
  read: (number: number) => Promise<Stored>;
}

export interface Stored {
  commlog: Commlog;
  etag: string | null;
}

/** What becomes of the signature with a save: a new one, or none any more. */
export interface Signing {
  drawn?: Drawn | undefined;
  isCleared?: boolean;
}

export type Outcome =
  | { ok: true }
  /**
   * `theirs`: somebody else changed it meanwhile; the next save goes over that. `goesAgain`: no answer came to what was saved by itself; the
   * very same goes once more by itself. `isOpen`: nobody knows whether it was saved, and nothing goes out any more until somebody presses
   * Retry or Save.
   */
  | { ok: false; error: unknown; theirs?: Draft; goesAgain?: true; isOpen?: true };

type How = "Autosave" | "Save";
const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : undefined);
const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;
/** Whether it may have arrived all the same. Without a way to the server it certainly has not (docs/web-server.md). */
const isOpen = (error: unknown) =>
  isInDoubt(error) || (error instanceof ApiError && error.status >= 500 && error.code !== "api_unreachable");

/** A request to which no answer came. */
interface Open extends Sent {
  error: unknown;
  /** It went out more than once. */
  isRepeated: boolean;
}

/** A request as it went out. `to`: the entry that it changes; null for the one that enters it. */
interface Sent {
  to: { number: number; etag: string | null } | null;
  body: Schemas["CommlogNew"] | Schemas["CommlogChange"];
  draft: Draft;
  how: How;
  signing: Signing;
}

/** An entry as somebody saw it who wants to delete it. */
export interface ToDelete {
  etag: string | null;
  drafts: readonly Draft[];
}

export class Entry {
  /** What was last sent and answered: the text as it was typed, as the API may store it with a card number masked. */
  #stored: { number: number; etag: string | null; draft: Draft } | null;
  /** The save of which nobody knows whether it arrived. It goes again as it was and with its key, so that nothing is entered twice. */
  #open: Open | null = null;
  /** Somebody pressed Save. From then on it stays. */
  #isKept = false;
  #last: Promise<unknown> = Promise.resolve();
  readonly #isNew: boolean;

  constructor(
    readonly wire: Wire,
    readonly zone: Zone,
    of: { PatNum: number } | Stored,
  ) {
    this.#isNew = "PatNum" in of;
    this.#stored = "PatNum" in of ? null : this.#taken(of);
    this.PatNum = "PatNum" in of ? of.PatNum : (of.commlog.PatNum ?? 0);
  }
  readonly PatNum: number;

  #taken({ commlog, etag }: Stored) {
    return { number: commlog.CommlogNum ?? 0, etag, draft: draftOf(commlog, this.zone) };
  }

  #next<T>(job: () => Promise<T>): Promise<T> {
    const next = this.#last.then(job);
    this.#last = next.catch(() => {});
    return next;
  }

  /** The text that the API has; null while it has none. */
  get saved(): Draft | null {
    return this.#stored?.draft ?? null;
  }

  /** How the save that is still open was sent; null if none is. */
  get openAs(): How | null {
    return this.#open?.how ?? null;
  }

  /** The page has read the entry anew. */
  takes(stored: Stored): void {
    if (!this.#isNew) this.#stored = this.#taken(stored);
  }

  /**
   * A save that is still open goes first, and after it what was written since; without a `draft` only that one. What was saved by itself goes
   * again by itself, once. Anything else waits for a person. `isByPerson`: with Save, and with Retry.
   */
  save(draft: Draft | null, how: How, signing: Signing = {}, isByPerson = how === "Save"): Promise<Outcome> {
    return this.#next(async () => {
      const open = this.#open;
      if (open) {
        // Here and not where it is called: this one may have waited behind the one that got no answer.
        if (!isByPerson && !this.#goesAgain) return this.#failed(open.error);
        const outcome = await this.#send(open, true);
        if (!outcome.ok) return outcome;
        const { drawn, isCleared } = open.signing;
        const isAll =
          draft !== null &&
          open.how === "Save" &&
          isSame(open.draft, draft) &&
          drawn === signing.drawn &&
          Boolean(isCleared) === Boolean(signing.isCleared);
        if (isAll) return outcome;
      }
      if (!draft) return { ok: true };
      return this.#stored ? this.#change(this.#stored, draft, how, signing) : this.#add(draft, how, signing);
    });
  }

  /** Whether the open save may go once more without a person. Never one that somebody pressed. */
  get #goesAgain(): boolean {
    return this.#open?.how === "Autosave" && !this.#open.isRepeated;
  }

  #failed(error: unknown): Outcome {
    return { ok: false, error, ...(this.#open && (this.#goesAgain ? { goesAgain: true } : { isOpen: true })) };
  }

  #add(draft: Draft, how: How, signing: Signing): Promise<Outcome> {
    const body = {
      ...newBody(draft, this.PatNum, this.zone),
      ...(how === "Autosave" && { Autosave: true }),
      ...(signing.drawn && { Drawn: signing.drawn }),
    };
    return this.#send({ to: null, body, draft, how, signing });
  }

  async #change(
    { number, etag, draft: before }: { number: number; etag: string | null; draft: Draft },
    draft: Draft,
    how: How,
    signing: Signing,
  ): Promise<Outcome> {
    const changes: Schemas["CommlogChange"] = {
      ...changeBody(before, draft, this.zone),
      ...(signing.drawn ? { Drawn: signing.drawn } : signing.isCleared && { Signature: "" }),
    };
    if (Object.keys(changes).length === 0) {
      if (!this.#isNew || how === "Autosave") return { ok: true };
      // The security log has a line for Save, also when everything was saved by itself before.
      changes.Note = draft.note;
    }
    const body = { ...changes, ...(this.#isNew && { OfNewEntry: how }) };
    return this.#send({ to: { number, etag }, body, draft, how, signing });
  }

  async #send(sent: Sent, isRepeated = false): Promise<Outcome> {
    const { to, draft, how, signing } = sent;
    let last = sent;
    let answer = to
      ? await this.wire.update(to.number, sent.body, to.etag)
      : await this.wire.create(sent.body as Schemas["CommlogNew"]);
    if (to && !answer.ok && codeOf(answer.error) === "not_new") {
      // Open for longer than a day: a change like any other.
      const { OfNewEntry: _, ...body } = sent.body as Schemas["CommlogChange"];
      last = { ...sent, body };
      answer = await this.wire.update(to.number, body, to.etag);
    }
    this.#open = !answer.ok && isOpen(answer.error) ? { ...last, error: answer.error, isRepeated } : null;
    if (answer.ok) {
      this.#stored = { number: to?.number ?? answer.data.CommlogNum ?? 0, etag: answer.etag, draft };
      return this.#done(how);
    }
    if (!to || !(answer.error instanceof ApiError && answer.error.status === 412)) return this.#failed(answer.error);
    const now = await this.wire.read(to.number).catch(() => null);
    if (!now) return answer;
    this.#stored = this.#taken(now);
    const theirs = this.#stored.draft;
    // Saved already: only its answer was lost.
    if (isSame(theirs, draft) && Boolean(now.commlog.Signature) === Boolean(signing.drawn)) return this.#done(how);
    return { ...answer, theirs };
  }

  #done(how: How): Outcome {
    if (how === "Save") this.#isKept = true;
    return { ok: true };
  }

  /**
   * Closed without Save: what was saved by itself is deleted. An entry that was there before stays as it is. One that was entered by itself and
   * got no answer goes once more, as only its answer says which entry to delete. While a save waits for a person nothing is sent: whoever
   * leaves then is told that it may be in the chart.
   */
  discard(): Promise<Outcome> {
    return this.#next(async () => {
      if (!this.#isNew || this.#isKept) return { ok: true };
      const open = this.#open;
      if (open && !this.#goesAgain) return this.#failed(open.error);
      if (open && !open.to) {
        const outcome = await this.#send(open, true);
        if (!outcome.ok) return outcome;
      }
      if (!this.#stored) return { ok: true };
      const { number, etag, draft } = this.#stored;
      const own = { etag, drafts: [draft, ...(open ? [open.draft] : [])] };
      const outcome = await this.#remove(number, "AutosaveDiscarded", own);
      if (outcome.ok) this.#stored = null;
      return outcome;
    });
  }

  /** What the question is about, before it is asked. `draft`: what is typed here may be saved by itself while the question stands. */
  toDelete(draft: Draft): ToDelete {
    return { etag: this.#stored?.etag ?? null, drafts: [draft, ...(this.#stored ? [this.#stored.draft] : [])] };
  }
  /** It goes only as the question was about it: what a colleague writes in it meanwhile isn't deleted with it. */
  remove(asked: ToDelete): Promise<Outcome> {
    return this.#next(async () => (this.#stored ? this.#remove(this.#stored.number, "Deleted", asked) : { ok: true }));
  }

  async #remove(number: number, reason: "Deleted" | "AutosaveDiscarded", asked: ToDelete): Promise<Outcome> {
    try {
      const { commlog, etag } = await this.wire.read(number);
      const now = draftOf(commlog, this.zone);
      if (!isSameVersion(etag, asked.etag) && !asked.drafts.some((one) => isSame(one, now)))
        return { ok: false, error: changedElsewhere };
      let answer = await this.wire.remove(number, reason, etag);
      if (!answer.ok && codeOf(answer.error) === "not_new") answer = await this.wire.remove(number, "Deleted", etag);
      // Gone already.
      return answer.ok || isGone(answer.error) ? { ok: true } : answer;
    } catch (error) {
      return isGone(error) ? { ok: true } : { ok: false, error };
    }
  }
}
