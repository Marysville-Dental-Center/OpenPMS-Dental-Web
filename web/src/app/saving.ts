// SPDX-License-Identifier: AGPL-3.0-or-later
// One way to save, for all pages: the version that was read, a key so that nothing is saved twice, and the screen as it is afterwards.
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Answer, ApiError, ask, type Signer } from "../api/client";
import { SCREENS } from "../api/screens";
import type { Operations, Schemas } from "../api/types";
import { leave } from "./data";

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
  if (result?.Result !== "There" || result.Operation !== name) {
    // Not waited for: what was saved is saved.
    void memory.invalidateQueries({ queryKey, exact: true });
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
const inDoubt = new Set(["save_in_doubt", "idempotency_in_progress"]);
/** Whether nobody knows if it was saved. Then the page says so and shows the record; it never sends it again by itself. */
export const isInDoubt = (error: unknown): boolean =>
  error instanceof ApiError ? inDoubt.has(error.code) : error instanceof TypeError;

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

/**
 * `const { save, isSaving } = useSave("confirmAppointment")`, then `await save({ Path, Body }, { etag, screens })`. It never throws: what
 * went wrong is in the answer, for `troubleOf`.
 */
export function useSave<N extends Name>(
  name: N,
): { save: (inputs: Inputs<N>, options?: SaveOptions) => Promise<Saved<N>>; isSaving: boolean } {
  const memory = useQueryClient();
  const [running, setRunning] = useState(0);
  const keys = useRef(new SaveKeys());
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);

  const send = useCallback(
    async (
      inputs: Inputs<N>,
      { etag, screens = [], deletes = [], signers = [], act }: SaveOptions = {},
    ): Promise<Saved<N>> => {
      // The API refuses a save that names a screen which it can't bring along. So any other one is read again.
      const first = screens.find((one) => SCREENS[name]?.includes(one.name));
      const others = screens.filter((one) => one !== first);
      const signing = signers.some(Boolean) ? ([signers[0]?.SignerId, signers[1]?.SignerId] as const) : undefined;
      // By the person and not by the sign-in: whoever signs in again for the same save doesn't make it another one.
      const all = textOf({ inputs, etag, act, by: signing && [signers[0]?.User.UserNum, signers[1]?.User.UserNum] });
      const isGoing = (is: boolean) => {
        for (const one of deletes) leave(memory, [one.name, one.inputs], is);
      };
      isGoing(true);
      setRunning((count) => count + 1);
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
        const result = (answer.data as { Screen?: ScreenResult } | undefined)?.Screen;
        if (first) await takeScreen(memory, first, result);
        for (const one of others) void memory.invalidateQueries({ queryKey: [one.name, one.inputs], exact: true });
        return { ok: true, data: answer.data, etag: answer.etag };
      } catch (error) {
        isGoing(false);
        keys.current.failed(all, error);
        // Nobody knows whether it was saved: then the words for that, and not those for a read.
        const isLost = error instanceof TypeError;
        return { ok: false, error: isLost ? lostAnswer(error) : error };
      } finally {
        if (isHere.current) setRunning((count) => count - 1);
      }
    },
    [memory, name],
  );
  // A second click before the answer is no second save.
  const sent = useRef<{ text: string; answer: Promise<Saved<N>> } | null>(null);
  const save = useCallback(
    (inputs: Inputs<N>, options?: SaveOptions) => {
      const text = textOf([inputs, options?.etag, options?.act, options?.signers?.map((one) => one?.SignerId)]);
      if (sent.current?.text === text) return sent.current.answer;
      const answer = send(inputs, options).finally(() => {
        if (sent.current?.answer === answer) sent.current = null;
      });
      sent.current = { text, answer };
      return answer;
    },
    [send],
  );
  return { save, isSaving: running > 0 };
}

export type Question = NonNullable<Schemas["Problem"]["question"]>;
/** What the API wants to know before it saves: ask, then save again with the answer. */
export const questionOf = (error: unknown): Question | undefined =>
  error instanceof ApiError && error.code === "question" ? error.problem.question : undefined;
