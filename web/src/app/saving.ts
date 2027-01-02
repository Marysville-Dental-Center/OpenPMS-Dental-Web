// SPDX-License-Identifier: AGPL-3.0-or-later
// One way to save, for all pages: the version that was read, a key so that nothing is saved twice, and the screen as it is afterwards.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Answer, ApiError, ask, type Signer } from "../api/client";
import { tables } from "../api/tables";
import type { Operations, Schemas } from "../api/types";
import { useWrongFields } from "../ui/wrong";
import { holdReads, isNewer, leave, readAgain, readUntold } from "./data";
import { type DoubtWords, type Held, useHolding, wordsOf } from "./doubt";
import { isMaybeOwn, markMaybeOwn } from "./ownSave";
import { useOwnPanel } from "./panel";
import { namedBeside } from "./recordNames";
import { anotherUser, useIsAnothers } from "./whosePage";

type Name = keyof Operations;
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;

interface AnyScreen {
  name: Name;
  inputs: object;
}
interface OneScreen<N extends Name> extends AnyScreen {
  name: N;
  // Any read has at most these. Without them this would be an empty type, which TypeScript compares with each of the names: too many.
  inputs: Inputs<N> & { Path?: unknown; Query?: unknown; Body?: unknown };
}
/**
 * A read whose answer is on the screen, by the same name and inputs as in `useApi`. Of any read the inputs are only some object: those of
 * a thousand operations together are more than TypeScript works out.
 */
export type Screen<N extends Name = Name> = Name extends N ? AnyScreen : OneScreen<N>;

/** The reads of these operations that are on the screen just now, for the `screens` of a save: the first of them comes with its answer. */
export const screensNow = (memory: QueryClient, names: readonly Name[]): Screen[] =>
  names.flatMap((name) =>
    memory
      .getQueryCache()
      .findAll({ queryKey: [name], type: "active" })
      .map(({ queryKey }) => ({ name, inputs: queryKey[1] }) as Screen),
  );

/**
 * What goes out whatever stands in the fields: it names only a record (Delete, Stop, Finish), or takes nothing from a form. Of the logs only
 * printing goes by the fields, as what is printed does.
 */
const takesNothing = (name: string, inputs: { Query?: unknown; Body?: unknown }): boolean =>
  (!inputs.Query && !inputs.Body) ||
  /^log(?!Printing)/.test(name) ||
  ["markTaskRead", "refreshDatedTasks", "setUserOdPrefs", "setUserApptView", "punchClockEvent"].includes(name);
const unreadable = (title: string) => new ApiError({ type: "", title, status: 422, code: "fields_wrong" }, null);

/** As the header `Openpms-Screen` wants it: every input written as a query. */
export function screenText({ name, inputs }: Screen): string {
  const { Path, Query, Body } = inputs as Record<string, Record<string, unknown> | undefined>;
  const words = Object.entries({ ...Path, ...Query, ...Body })
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([field, value]) => `${field}=${[value].flat().map(String).map(encodeURIComponent).join(",")}`);
  return [name, words.join("&")].filter(Boolean).join("?");
}

interface ScreenResult {
  Operation: string;
  Result: "There" | "LeftOut" | "NotAllowed" | "Failed";
  Body?: unknown;
  ETag?: string;
  AsOf?: string;
}

/** Puts the screen that came with a save in its place, or has it read again. */
async function takeScreen(memory: QueryClient, { name, inputs }: Screen, result: ScreenResult | undefined) {
  const queryKey = [name, inputs];
  if (result?.Result !== "There" || result.Operation !== name || isNewer(memory, queryKey, result.AsOf)) {
    // Not waited for: what was saved is saved.
    readAgain(memory, queryKey);
    return;
  }
  // A read that is on its way may be from before the save.
  await memory.cancelQueries({ queryKey, exact: true });
  memory.setQueryData<Answer<unknown>>(queryKey, {
    data: result.Body,
    etag: result.ETag ?? null,
    notModified: false,
    asOf: result.AsOf ?? null,
  });
}

const files = new WeakMap<object, string>();
/** All of a save, as a text. A file says nothing of itself there, so each has a number: another file is another save. */
export const textOf = (save: unknown): string =>
  JSON.stringify(save, (_, value: unknown) => {
    if (!(value instanceof FormData || value instanceof Blob)) return value;
    const number = files.get(value) ?? `file ${crypto.randomUUID()}`;
    files.set(value, number);
    return number;
  });

/**
 * The keys of the saves of which nobody knows yet whether they are done. The same save sent again has the same one, and the API does it only
 * once; also when another one was tried in between, or somebody who goes back to the first would do it twice. Another text, or the same after
 * an answer, is another save.
 */
export class SaveKeys {
  readonly #open = new Map<string, string>();
  readonly #lost = new Set<string>();

  /** `save`: `textOf` all of it. */
  for(save: string): string {
    const key = this.#open.get(save) ?? crypto.randomUUID();
    this.#open.set(save, key);
    return key;
  }

  /** It is done. That says nothing about the others. */
  settled(save: string): void {
    this.#open.delete(save);
    this.#lost.delete(save);
  }

  /**
   * It wasn't done, or nobody knows. One that was lost once keeps its key until it is done: a later no may be for that try alone, as when the
   * sign-in has ended. The API remembers no refusals, so the key does no harm.
   */
  failed(save: string, error: unknown): void {
    if (isInDoubt(error) || (error instanceof ApiError && error.status >= 500)) this.#lost.add(save);
    else if (!this.#lost.has(save)) this.#open.delete(save);
  }
}

const lostAnswer = (cause: TypeError) =>
  Object.assign(new ApiError({ type: "", title: "No answer", status: 0, code: "save_in_doubt" }, null), { cause });

/** The second: the first try is still running, so what becomes of it isn't known yet, and another key would do it a second time. */
const inDoubt = new Set(["save_in_doubt", "idempotency_in_progress", "deletion_in_doubt"]);
/** Whether nobody knows if it was saved. Then the page says so and shows the record; it never sends it again by itself. */
export const isInDoubt = (error: unknown): boolean =>
  error instanceof ApiError ? inDoubt.has(error.code) : error instanceof TypeError;

/** The server was asked and says itself why nothing was begun; `_refused`: another company that it asked has said no. */
const isSurelyNot = (error: ApiError): boolean =>
  error.code === "api_unreachable" ||
  (error.status === 502 && error.code.endsWith("_refused")) ||
  (error.status === 503 && !["no_problem", ...stopsHalfway].includes(error.code));
/** With these a part may be stored, and the same save with its key goes on from there. */
const stopsHalfway = ["save_stopped", "database_unavailable", "settings_unavailable"];

/**
 * Whether a save may be done although it came back with an error: no answer, or a fault of the server while it was at it. A save is stored in
 * several steps, so after a 5xx a part of it can be there.
 */
export const mayBeDone = (error: unknown): boolean =>
  isInDoubt(error) || (error instanceof ApiError && error.status >= 500 && !isSurelyNot(error));

/** `lost`: nobody knows whether it was saved. `maybe`: a later save was refused, as the record has changed, and that may have been the lost one. */
export type OwnSave = "lost" | "maybe" | null;
export const ownSaveOf = (error: unknown): OwnSave => (isInDoubt(error) ? "lost" : isMaybeOwn(error) ? "maybe" : null);

const isDeletion = (name: string): boolean => /^(delete|remove|discard)[A-Z]/.test(name);
/** So long after a lost answer the page asks what became of a deletion, in milliseconds. */
const pauses = [1000, 3000];
const isGone = (error: unknown): boolean => error instanceof ApiError && (error.status === 404 || error.status === 410);
/** The page couldn't find out. */
const deletionInDoubt = (cause: unknown, gone: string) =>
  Object.assign(
    new ApiError({ type: "", title: `It may be ${gone} already`, status: 0, code: "deletion_in_doubt" }, null),
    { cause },
  );

/** A no for that try alone. Of the first one it says nothing: nobody is signed in any more, or the server is away. */
export const isForThisTry = (error: unknown): boolean =>
  error instanceof ApiError &&
  // The claims went; only what was kept of them can't be read just now.
  error.code !== "acknowledgement_unavailable" &&
  (error.status === 401 || error.status === 429 || error.status >= 500 || ofThisTry.has(error.code));
const ofThisTry = new Set([
  "another_user",
  "in_hand",
  "csrf_failed",
  "send_again",
  "operation_not_allowed",
  "reading_only",
]);

/**
 * They make no record that could be there twice, and the page asks for most of them by itself: a line in a log, what is read or tried out, a small
 * choice of one's own, the mark that one has seen something. Nobody is kept from the page because of them.
 */
const isSmall = (name: string): boolean =>
  /^(log|preview|validate|check|test|list)[A-Z]/.test(name) ||
  ["markTaskRead", "refreshDatedTasks", "setUserOdPrefs", "setUserApptView"].includes(name);

export interface Doubt {
  /** As one speaks of it: "the payment". Without it, "it". */
  record?: string;
  /** The button and what it does, where the operation's name doesn't say it. */
  words?: Omit<DoubtWords, "record">;
  /**
   * The page has a rule of its own for a save without an answer, and gets the error at once: what saves by itself while one writes, a log that
   * nobody waits for, or what asks the server what became of it. It must not let anything else go out in place of the lost one.
   */
  hasOwnRule?: boolean;
  /** It saves by itself what has nothing to do with the fields beside it, as a note while one writes. Else nothing goes out while one of them can't be read. */
  isAside?: boolean;
  /** A fault of the server that says all the same what was made, as a clone whose insurance wasn't copied. */
  isAnswer?: (error: ApiError) => boolean;
  /** What a deletion does, where the button says another word than Delete: "dropped". */
  gone?: string;
}

export interface SaveOptions {
  /** The `ETag` with which the record was read. */
  etag?: string | null | undefined;
  /**
   * What is on the screen and shall be right after the save. The first that the save can bring along (`x-screens` in the API's specification)
   * comes with its answer; the others are read again.
   */
  screens?: readonly Screen[];
  /** What this save deletes, as it was read: it isn't read once more only to hear that it is gone. */
  deletes?: readonly Screen[];
  /**
   * Two saves alike are one and the same, unless they say here that they are two acts: each scan of an item counts it once more. A number of
   * its own for each. It stays here and isn't sent.
   */
  act?: string | number;
  /** Who signs in the first and in the second box, where that is somebody else than who is signed in (`useSigner`). */
  signers?: readonly [first?: Signer | null | undefined, second?: Signer | null | undefined];
}

export type Saved<N extends Name> =
  { ok: true; data: Operations[N]["Answer"]; etag: string | null } | { ok: false; error: unknown };

/** What was answered to the questions of a save that got no answer. */
export type Given = Readonly<Record<string, string>>;
const remembers = new WeakMap<object, (given: Given) => void>();
/** For `useSaveAsking`: this very save, with its version, asked all this and then got no answer. One changed letter makes it another save. */
export const rememberGiven = (first: Saved<Name>, given: Given): void => remembers.get(first)?.(given);
/** It was asked before, so it didn't go out without the answers: these. They are given once. */
export const givenBefore = (error: unknown): Given | undefined =>
  error instanceof ApiError && error.code === "answered_before"
    ? (error.problem as { Given?: Given }).Given
    : undefined;
const answeredBefore = (Given: Given) =>
  new ApiError({ type: "", title: "Answered before", status: 0, code: "answered_before", Given } as never, null);

/**
 * `const { save, isSaving } = useSave("confirmAppointment")`, then `await save({ Path, Body }, { etag, screens })`. It never throws: what
 * went wrong is in the answer, for `troubleOf`.
 *
 * A save without a version makes something new or does something, so a second one would do it twice. When nobody knows what became of it
 * (`mayBeDone`), it doesn't come back: the page is closed under a question, and the same save goes once more, until an answer is there
 * (doubt.tsx). With a version the API refuses a second one by itself. After a lost answer to a deletion the page finds out by itself: the very same
 * request with its key and its version is answered with what became of the first, or is done now, as the person wanted it of exactly this state,
 * or is refused, and then it surely wasn't deleted.
 */
export function useSave<N extends Name>(
  name: N,
  { record, words, hasOwnRule = false, isAside = false, isAnswer, gone = "deleted" }: Doubt = {},
): { save: (inputs: Inputs<N>, options?: SaveOptions) => Promise<Saved<N>>; isSaving: boolean } {
  const memory = useQueryClient();
  const [running, setRunning] = useState(0);
  const keys = useRef(new SaveKeys());
  /** The versions with which a save went out that got no answer. */
  const lost = useRef(new Set<string>());
  const isHere = useRef(true);
  const isAnothers = useIsAnothers();
  const fields = useWrongFields();
  const hold = useHolding();
  const panel = useOwnPanel();
  const held = useRef(new Set<Held>());
  useEffect(() => {
    isHere.current = true;
    const all = held.current;
    return () => {
      isHere.current = false;
      for (const one of all) one.end();
    };
  }, []);
  const spoken = useRef({ record, words, isAnswer });
  spoken.current = { record, words, isAnswer };

  /** What became of a deletion whose answer was lost. */
  const foundOut = useCallback(
    async (again: () => Promise<Saved<N>>, first: unknown): Promise<Saved<N>> => {
      let last = first;
      for (const pause of pauses) {
        await new Promise((done) => setTimeout(done, pause));
        const saved = await again();
        // Gone: by the first try, as it was still there when somebody wanted it deleted.
        if (!saved.ok && isGone(saved.error))
          return { ok: true, data: undefined as Operations[N]["Answer"], etag: null };
        if (saved.ok || !(mayBeDone(saved.error) || isForThisTry(saved.error))) return saved;
        last = saved.error;
      }
      return { ok: false, error: deletionInDoubt(last, gone) };
    },
    [gone],
  );
  /** Goes out once, with its key. */
  const sendOnce = useCallback(
    async (
      inputs: Inputs<N>,
      { etag, screens = [], deletes = [], signers = [] }: SaveOptions,
      all: string,
    ): Promise<Saved<N>> => {
      // The page is still there under the cover, or is just going away: nothing of it goes out in the name of who came after.
      if (isAnothers()) return { ok: false, error: anotherUser() };
      // The API refuses a save that names a screen which it can't bring along. So any other one is read again.
      const first = screens.find((one) => tables()?.SCREENS[name]?.includes(one.name));
      const others = screens.filter((one) => one !== first);
      const signing = signers.some(Boolean) ? ([signers[0]?.SignerId, signers[1]?.SignerId] as const) : undefined;
      const isGoing = (is: boolean) => {
        for (const one of deletes) leave(memory, [one.name, one.inputs], is);
      };
      isGoing(true);
      const goOn = holdReads(memory);
      try {
        const answer: Answer<Operations[N]["Answer"]> = await (
          ask as (name: N, inputs: Inputs<N>, options: object) => Promise<Answer<Operations[N]["Answer"]>>
        )(name, inputs, {
          idempotencyKey: keys.current.for(all),
          ...(etag && { ifMatch: etag }),
          ...(signing && { signers: signing }),
          ...(first && { screen: screenText(first) }),
        });
        keys.current.settled(all);
        lost.current.clear();
        const result = (answer.data as { Screen?: ScreenResult } | undefined)?.Screen;
        // Before the screen that came with the answer, which is as new as can be.
        if (!isSmall(name)) readUntold(memory);
        if (first) await takeScreen(memory, first, result);
        readAgain(memory, ...others.map((one) => [one.name, one.inputs]));
        return { ok: true, data: answer.data, etag: answer.etag };
      } catch (error) {
        isGoing(false);
        keys.current.failed(all, error);
        // Nobody knows whether it was saved: then the words for that, and not those for a read.
        const fault = error instanceof TypeError ? lostAnswer(error) : error;
        if (etag) {
          const version = textOf([(inputs as { Path?: object }).Path, etag]);
          if (mayBeDone(fault)) lost.current.add(version);
          else if (fault instanceof ApiError && fault.status === 412 && lost.current.has(version)) markMaybeOwn(fault);
        }
        return { ok: false, error: fault };
      } finally {
        goOn();
      }
    },
    [memory, name, isAnothers],
  );
  /** In doubt, and the page is open again: a second person has to sign once more. */
  const kept = useRef<{ inputs: Inputs<N>; options: SaveOptions; all: string } | null>(null);
  const send = useCallback(
    async (asked: Inputs<N>, options: SaveOptions = {}): Promise<Saved<N>> => {
      const { etag, act, signers } = options;
      const by = signers?.some(Boolean) ? [signers[0]?.User.UserNum, signers[1]?.User.UserNum] : undefined;
      const now = kept.current ?? {
        inputs: asked,
        options,
        // By the person and not by the sign-in: whoever signs in again for the same save doesn't make it another one.
        all: textOf({ inputs: asked, etag, act, by }),
      };
      const of = { ...now.options, ...(signers && { signers }) };
      const asks = of.etag || hasOwnRule || isSmall(name) ? null : hold;
      /** No answer came to an earlier try. */
      let isOld = kept.current !== null;
      let waits: Held | null = null;
      setRunning((count) => count + 1);
      try {
        for (;;) {
          const saved = await sendOnce(now.inputs, of, now.all);
          kept.current = null;
          if (saved.ok) return saved;
          const { error } = saved;
          if (of.etag && !hasOwnRule && isDeletion(name) && mayBeDone(error))
            return await foundOut(() => sendOnce(now.inputs, of, now.all), error);
          if (!asks || !isHere.current) return saved;
          if (error instanceof ApiError && spoken.current.isAnswer?.(error)) return saved;
          if (isOld && error instanceof ApiError && error.code === "signer_ended") {
            kept.current = now;
            return saved;
          }
          if (!mayBeDone(error) && !(isOld && isForThisTry(error))) return saved;
          isOld = true;
          if (!waits) {
            const { record, words } = spoken.current;
            waits = asks({ ...wordsOf(name, record), ...words }, panel);
            held.current.add(waits);
          }
          if (!(await waits.wait(error))) return saved;
        }
      } finally {
        if (waits) {
          held.current.delete(waits);
          waits.end();
        }
        if (isHere.current) setRunning((count) => count - 1);
      }
    },
    [name, sendOnce, foundOut, hold, hasOwnRule, panel],
  );
  /** By all of a save as it goes out before anything is asked. */
  const given = useRef(new Map<string, Given>());
  // A second click before the answer is no second save.
  const sent = useRef<{ text: string; answer: Promise<Saved<N>> } | null>(null);
  const save = useCallback(
    (inputs: Inputs<N>, options?: SaveOptions) => {
      const wrong = isAside || takesNothing(name, inputs) ? null : fields.refuse();
      if (wrong !== null) return Promise.resolve<Saved<N>>({ ok: false, error: unreadable(wrong) });
      const text = textOf([inputs, options?.etag, options?.act, options?.signers?.map((one) => one?.SignerId)]);
      if (sent.current?.text === text) return sent.current.answer;
      const keeps = (saved: Saved<N>): Saved<N> => {
        remembers.set(saved, (all) => void given.current.set(text, all));
        return saved;
      };
      const before = given.current.get(text);
      if (before) {
        given.current.delete(text);
        return Promise.resolve(keeps({ ok: false, error: answeredBefore(before) }));
      }
      const answer = send(inputs, options)
        .then(keeps)
        .finally(() => {
          if (sent.current?.answer === answer) sent.current = null;
        });
      sent.current = { text, answer };
      return answer;
    },
    [send, name, isAside, fields],
  );
  return { save, isSaving: running > 0 };
}

export type Question = NonNullable<Schemas["Problem"]["question"]>;
/** What the API wants to know before it saves: ask, then save again with the answer. Its records stand there by their names. */
export const questionOf = (error: unknown): Question | undefined => {
  const question = error instanceof ApiError && error.code === "question" ? error.problem.question : undefined;
  return question && { ...question, text: namedBeside((error as ApiError).problem, question.text) };
};
