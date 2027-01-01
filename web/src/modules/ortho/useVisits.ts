// SPDX-License-Identifier: AGPL-3.0-or-later
// The rows with what was typed into them, and their save. What is typed stays here until it is saved, also when somebody takes the chart over.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type Signer } from "../../api/client";
import type { Operations, Schemas } from "../../api/types";
import { useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { hasFeature } from "../../app/picking/server";
import { troubleOf } from "../../app/problems";
import { useSigner } from "../../app/Signer";
import { isInDoubt, useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import type { Day } from "../../ui/dates";
import type { Lists } from "./lists";
import { type Lock, useLock } from "./useLock";
import {
  afterSent,
  bodyOf,
  type Change,
  type Changes,
  hasToday,
  inTime,
  isChanged,
  isDoneIn,
  newVisit,
  type Sent,
  type Visit,
  visitsOf,
} from "./visits";

type Window = Schemas["OrthoChartWindow"];
export const windowInputs = (PatNum: number): Omit<Operations["getOrthoChartWindow"], "Answer"> => ({
  Path: { PatNum },
  Query: { Parts: ["Ortho"] },
});

type Body = Operations["saveOrthoChart"]["Body"];
/** Still nobody knows, or that answer was for this try alone: the sign-in has ended, the server was away. */
const isOpen = (error: unknown): boolean =>
  isInDoubt(error) || (error instanceof ApiError && (error.status === 401 || error.status >= 500));

type Sending = "nothing" | "saved" | { error: unknown };

const noChanges: Changes = new Map();
const noVisits: readonly Visit[] = [];
/** The row that today gets by itself. */
const todayKey = -1;

export const holderName = (lock: Lock | null, lists: Lists): string => {
  if (!lock || lock.Holder === "Free") return "Nobody";
  if (lock.Holder === "LocalSwitch") return "Somebody who is signing";
  return lists.user(lock.UserNum)?.UserName ?? "Another user";
};

const wordsOf = (error: unknown) => {
  const { title, text } = troubleOf(error);
  return `${title}. ${text}`.replaceAll("..", ".").trim();
};

export function useVisits(window: Window, lists: Lists, { today, mayEdit }: { today: Day; mayEdit: boolean }) {
  const { PatNum, Patient } = window;
  const { UserNum } = useSession().session.User;
  const memory = useQueryClient();
  const tell = useTell();
  const { save, isSaving } = useSave("saveOrthoChart", { hasOwnRule: true });
  const [changes, setChanges] = useState(noChanges);
  const [added, setAdded] = useState(noVisits);
  const [isLeftUnsaved, setLeftUnsaved] = useState(false);
  const count = useRef(todayKey);

  const readAgain = useCallback(
    () => memory.invalidateQueries({ queryKey: ["getOrthoChartWindow", windowInputs(PatNum)], exact: true }),
    [memory, PatNum],
  );

  const known = useMemo(() => new Set(lists.fields.map((one) => one.Description)), [lists]);
  const stored = useMemo(() => visitsOf(window.Rows), [window.Rows]);

  // What the one before has signed goes with them.
  const signer = useSigner(() =>
    setChanges((before) =>
      [...before.values()].some((one) => one.signer !== null)
        ? new Map(
            [...before].map(([key, one]) => [key, one.signer === null ? one : { ...one, strokes: [], signer: null }]),
          )
        : before,
    ),
  );

  /** The last save that got no answer. Until it is known whether it was done, nothing else is saved. */
  const lost = useRef<(Sent & { body: Body; who: Signer | null }) | null>(null);

  /** At once, as the next save may come before the page is drawn again. */
  const hold = ({ visits, changes }: Sent) => {
    now.current = { ...now.current, visits, changes };
    setChanges(changes);
  };

  /** It was done. What is left to save, and the rows that it is for. */
  const settle = (sent: Sent, rows: readonly Visit[]): Sent => {
    lost.current = null;
    const { changes, numbers } = afterSent(sent, now.current.changes, rows);
    const others = now.current.visits.filter(({ key }) => key < 0 && !numbers.has(key));
    const left = { visits: [...rows, ...others], changes };
    hold(left);
    setAdded((before) => before.filter(({ key }) => !numbers.has(key)));
    return left;
  };

  const post = async (body: Body, who: Signer | null) => {
    const saved = await save(
      { Body: body },
      {
        screens: [{ name: "getOrthoChartWindow", inputs: windowInputs(PatNum) }],
        ...(who && { signers: [who] }),
      },
    );
    // With the save the web server has ended their sign-in.
    if (saved.ok && who) signer.used();
    return saved;
  };

  const sendNow = async (more: { TakenOver?: boolean }): Promise<Sending> => {
    let { visits, changes } = now.current;
    let isSaved = false;
    if (lost.current) {
      // The same again, to the letter and with its key: the API does it if it wasn't done, and otherwise only says what came of it. With anything
      // else in it, as what was typed since or that somebody took the chart, it would be another save, and a new row would be there twice.
      const before = lost.current;
      const { body, who, ...sent } = before;
      const person = now.current.signer;
      // Whoever has signed in again for it signs the same save.
      const again = await post(body, who && person?.User.UserNum === who.User.UserNum ? person : who);
      if (lost.current !== before) {
        // The rows have shown meanwhile that it was done.
        isSaved = true;
        ({ visits, changes } = now.current);
      } else if (again.ok) {
        isSaved = true;
        ({ visits, changes } = settle(sent, visitsOf(again.data.Rows)));
      } else if (isOpen(again.error)) return { error: again.error };
      else lost.current = null;
    }
    const { signer: signing } = now.current;
    const who = signing && [...changes.values()].some((change) => change.signer !== null) ? signing : null;
    const rows = bodyOf(visits, changes, { UserNum, hasSigner: who !== null });
    if (!rows) {
      if (isSaved) setLeftUnsaved(false);
      return isSaved ? "saved" : "nothing";
    }
    const body = { PatNum, ...rows, ...more };
    const saved = await post(body, who);
    if (!saved.ok) {
      if (isInDoubt(saved.error)) lost.current = { body, who, visits, changes };
      return { error: saved.error };
    }
    hold({ visits: visitsOf(saved.data.Rows), changes: noChanges });
    setAdded(noVisits);
    setLeftUnsaved(false);
    return "saved";
  };
  const running = useRef<Promise<unknown>>(Promise.resolve());
  /** One after the other: when somebody takes the chart while a save is on its way, what came of that is known first. */
  const send = (more: { TakenOver?: boolean }): Promise<Sending> => {
    const run = running.current.then(() => sendNow(more));
    running.current = run.catch(() => {});
    return run;
  };
  const capabilities = useApi("getCapabilities", {}).data?.data;
  const lock = useLock({
    PatNum,
    UserNum,
    isOn: mayEdit,
    takesFrom: hasFeature(capabilities?.Parts ?? [], "/orthocharts", "LockFrom"),
    onLost: async (by) => {
      // What is being typed counts too: the fields hand on every letter.
      const result = await send({ TakenOver: true });
      const head = `${holderName(by, lists)} took control of this ortho chart.`;
      if (result === "nothing") tell({ kind: "info", text: head });
      else if (result === "saved") tell({ kind: "warning", text: `${head} What you had entered was saved.` });
      else {
        setLeftUnsaved(true);
        tell({ kind: "danger", text: `${head} What you had entered isn't saved: ${wordsOf(result.error)}` });
      }
      if (result !== "saved") void readAgain();
    },
  });

  const isMine = lock.hold === "mine";
  const timeAt = useTimeAt();
  const visits = useMemo(() => {
    // Today has a row as soon as one has the chart. It is stored when something stands in it.
    const own =
      isMine && !hasToday(stored, known, today) ? [newVisit(todayKey, timeAt(today, 0), Patient.PriProv)] : [];
    const kept =
      own.length === 0 && changes.has(todayKey) ? [newVisit(todayKey, timeAt(today, 0), Patient.PriProv)] : [];
    return inTime([...stored, ...own, ...kept, ...added]);
  }, [stored, known, today, timeAt, isMine, Patient.PriProv, added, changes]);
  const now = useRef({ visits, changes, signer: signer.signer });
  now.current = { visits, changes, signer: signer.signer };

  // The rows are read again after a save without an answer. When all of it stands there, it was done.
  const settling = useRef(settle);
  settling.current = settle;
  useEffect(() => {
    if (!lost.current || !isDoneIn(lost.current, stored)) return;
    settling.current(lost.current, stored);
    tell({ kind: "done", text: "The ortho chart was saved after all." });
  }, [stored, tell]);

  const isUnsaved = visits.some((visit) => isChanged(visit, changes.get(visit.key)));
  useUnsaved(isUnsaved);

  const change = useCallback((visit: Visit, how: (before: Change | undefined) => Change | null) => {
    setChanges((before) => {
      const next = new Map(before);
      const result = how(before.get(visit.key));
      if (result && (visit.key < 0 || isChanged(visit, result))) next.set(visit.key, result);
      else next.delete(visit.key);
      return next;
    });
  }, []);

  return {
    visits,
    changes,
    known,
    change,
    isUnsaved,
    isSaving,
    readAgain: () => void readAgain(),
    /** Somebody has the chart now, and what was typed here couldn't be saved. It is still here. */
    isLeftUnsaved: isLeftUnsaved && isUnsaved,
    lock,
    /** Who signs here, when it is somebody else than who is signed in. */
    signer,
    add: (time: string, ProvNum: number | null): number => {
      count.current -= 1;
      const key = count.current;
      setAdded((before) => [...before, newVisit(key, time, ProvNum)]);
      return key;
    },
    /** A new row that isn't wanted after all. */
    drop: (key: number) => {
      setAdded((before) => before.filter((one) => one.key !== key));
      setChanges((before) => new Map([...before].filter(([one]) => one !== key)));
    },
    save: async (): Promise<boolean> => {
      const result = await send({});
      if (result === "nothing" || result === "saved") {
        tell({ kind: "done", text: result === "saved" ? "Ortho chart saved" : "There is nothing to save." });
        return true;
      }
      const { error } = result;
      if (error instanceof ApiError && error.code === "not_locked_by_you") lock.notOurs();
      if (isInDoubt(error)) void readAgain();
      tell({ kind: "danger", text: isInDoubt(error) ? wordsOf(error) : `Nothing was saved. ${wordsOf(error)}` });
      return false;
    },
    takeControl: async () => {
      const result = await lock.take();
      await readAgain();
      if (result === "changed")
        tell({ kind: "warning", text: "Another user just took control. To take control from them, try again." });
    },
  };
}
export type Visits = ReturnType<typeof useVisits>;
