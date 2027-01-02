// SPDX-License-Identifier: AGPL-3.0-or-later
// The selected patient. It goes along from module to module, and from window to window of one browser: as a number, without the server.
import { useLocation, useRouter } from "@tanstack/react-router";
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Schemas } from "../api/types";
import { useApi } from "./data";
import { useSidePanel } from "./panel";
import { hasFeature } from "./picking/server";

interface Selected {
  PatNum: number | null;
  /** The ones before, the last first. Only as long as one is signed in. */
  recent: readonly number[];
  /** Whether this window goes along when another patient is selected in another window. */
  follows: boolean;
  /** What a person chose. It stays with the window. */
  setFollows: (follows: boolean) => void;
  /** For a page that shows one patient's record alone: the window stays there until what this gives back is called, or a person chooses. */
  stay: () => () => void;
  /**
   * For whom somebody has before them already: a row of a list, a visit in the book. Nobody asks again there whether this patient may be opened.
   * `null`: nobody, as after a patient was merged into another or may not be opened. A patient's page then gives way to the first page.
   */
  select: (PatNum: number | null) => Promise<void>;
  /** A page of theirs shows without being asked first, as for a member of the family who is shown. By an address alone it is asked (`useMayOpen`). */
  letIn: (PatNum: number) => void;
  isLetIn: (PatNum: number) => boolean;
}

const Context = createContext<Selected | null>(null);

export function usePatient(): Selected {
  const selected = use(Context);
  if (!selected) throw new Error("usePatient needs a PatientProvider around it");
  return selected;
}

const inAddress = (path: string): number | null => {
  const number = /^\/patients\/(\d+)(?:\/|$)/.exec(path)?.[1];
  return number ? Number(number) : null;
};

/** What windows say to each other: a number that was selected, or "is anybody there?" and the answer to the one who asked. */
type Said = { PatNum: number | null } | { asks: string } | { answers: string };
const channelName = "openpms-patient";
/** In `window.name`, which outlives a reload and is no storage that others read. */
const staying = "openpms-stays";

/** `asksFirst`: who comes by an address is selected only once they are let in. The frame does it; a part alone in a test has nobody to ask. */
export function PatientProvider({ children, asksFirst = false }: { children: ReactNode; asksFirst?: boolean }) {
  const router = useRouter();
  const path = useLocation({ select: (location) => location.pathname });
  const { isUnsaved, mayLeave } = useSidePanel();
  const here = inAddress(path);
  const [PatNum, setPatNum] = useState(asksFirst ? null : here);
  const [letInto, setLetInto] = useState<ReadonlySet<number>>(() => new Set());
  const isLetIn = useCallback((one: number) => !asksFirst || letInto.has(one), [asksFirst, letInto]);
  const letIn = useCallback(
    (one: number) => setLetInto((before) => (before.has(one) ? before : new Set([...before, one]))),
    [],
  );
  const [recent, setRecent] = useState<readonly number[]>([]);
  const [isToFollow, setFollowing] = useState(() => window.name !== staying);
  const [isHeld, setHeld] = useState(false);
  const follows = isToFollow && !isHeld;
  const channel = useRef<BroadcastChannel | null>(null);
  const now = useRef({ path, PatNum, follows });
  now.current = { path, PatNum, follows };

  const setFollows = useCallback((is: boolean) => {
    setFollowing(is);
    setHeld(false);
    window.name = is ? "" : staying;
  }, []);
  const stay = useCallback(() => {
    setHeld(true);
    return () => setHeld(false);
  }, []);

  const take = useCallback((next: number | null) => {
    if (now.current.PatNum === next) return;
    const last = now.current.PatNum;
    setPatNum(next);
    setRecent((list) =>
      [...(last === null ? [] : [last]), ...list]
        .filter((one, at, all) => one !== next && all.indexOf(one) === at)
        .slice(0, 12),
    );
  }, []);

  /** Where a patient's page goes with another one: the address changes, and the module stays. Null: the page stays as it is. */
  const addressWith = useCallback((next: number | null): string | null => {
    const from = inAddress(now.current.path);
    if (from === null || from === next) return null;
    return next === null ? "/" : now.current.path.replace(/^\/patients\/\d+/, `/patients/${next}`);
  }, []);
  /** `isAsked`: about what isn't saved somebody was asked already, so the router doesn't ask once more. */
  const show = useCallback(
    (next: number | null, isAsked = false) => {
      const address = addressWith(next);
      if (next !== null) letIn(next);
      take(next);
      if (address === null) return;
      const options = isAsked ? { ignoreBlocker: true } : undefined;
      // Back would lead to whom one may not see.
      if (next === null) router.history.replace(address, undefined, options);
      else router.history.push(address, undefined, options);
    },
    [router, take, letIn, addressWith],
  );

  /** One question, where something isn't saved. Before it is answered nothing changes, neither here nor in the other windows. */
  const select = useCallback(
    async (next: number | null) => {
      const address = addressWith(next);
      if (address !== null && !(await mayLeave(address))) return;
      show(next, true);
      if (now.current.follows) channel.current?.postMessage({ PatNum: next } satisfies Said);
    },
    [mayLeave, show, addressWith],
  );

  // A link, the button Back or a bookmark led to another patient.
  const isFirst = useRef(asksFirst && here !== null);
  useEffect(() => {
    if (here === null || here === now.current.PatNum || !isLetIn(here)) return;
    take(here);
    // The window opened with this one: the others stay where they are.
    const wasFirst = isFirst.current;
    isFirst.current = false;
    if (now.current.follows && !wasFirst) channel.current?.postMessage({ PatNum: here } satisfies Said);
  }, [here, take, isLetIn]);

  useEffect(() => {
    const own = new BroadcastChannel(channelName);
    channel.current = own;
    // A tab that somebody opened at a patient beside others stays there. One opened by a button here goes along.
    const isOpenedHere = inAddress(now.current.path) !== null && window.opener === null && window.name !== staying;
    const me = crypto.randomUUID();
    own.onmessage = ({ data }: MessageEvent<Said>) => {
      if ("asks" in data) own.postMessage({ answers: data.asks } satisfies Said);
      else if ("answers" in data) {
        if (data.answers === me) setFollows(false);
      } else if (now.current.follows && !isUnsaved()) show(data.PatNum);
    };
    if (isOpenedHere) own.postMessage({ asks: me } satisfies Said);
    return () => {
      own.close();
      channel.current = null;
    };
  }, [isUnsaved, setFollows, show]);

  const value = useMemo(
    () => ({ PatNum, recent, follows, setFollows, stay, select, letIn, isLetIn }),
    [PatNum, recent, follows, setFollows, stay, select, letIn, isLetIn],
  );
  return <Context value={value}>{children}</Context>;
}

export type PatientRow = Schemas["PatientSearchRow"];

/** Why somebody can't be opened (`MayOpen`), in the words of the Windows app. */
export const notOpen =
  "This patient is assigned to a clinic that you are not authorized for. Contact an Administrator to grant you access or to create an " +
  "appointment in your clinic to avoid patient duplication.";

/** Who the patients with these numbers are. */
export function usePatients(all: readonly number[]) {
  // An address that somebody types can have a number that none has.
  const PatNums = all.filter((one) => one > 0);
  const answer = useApi(
    "searchPatients",
    { Body: { PatNums: [...PatNums], IncludeInactive: true, IncludeArchived: true, AllClinics: true } },
    { shown: { PatNums }, isOn: PatNums.length > 0 },
  );
  const rows = PatNums.length > 0 ? answer.data?.data.Items : [];
  return {
    ...answer,
    rows: rows && PatNums.map((one) => rows.find((row) => row.PatNum === one)).filter((row) => row !== undefined),
  };
}

/** With the server after 1.0: the types of the specification have neither yet. */
type WithPicture = { Picture?: { DocNum?: number } | null };

/**
 * The number of the patient's picture among the images; nothing without one, without the right to see it, and with a server that doesn't answer
 * it. It is asked by itself, so that the name is there whatever becomes of it.
 */
export function usePictureOf(PatNum: number): number | undefined {
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const Body = {
    PatNums: [PatNum],
    IncludeInactive: true,
    IncludeArchived: true,
    AllClinics: true,
    Parts: ["Picture"],
  };
  const { data } = useApi(
    "searchPatients",
    { Body: Body as Schemas["PatientSearch"] },
    {
      shown: { PatNums: [PatNum] },
      isOn: hasFeature(parts, "/patients", "SearchPictures"),
    },
  );
  return (data?.data.Items[0] as WithPicture | undefined)?.Picture?.DocNum;
}

/** As the Windows app writes a name: Sample, 'Annie' Anna B */
export function nameOf({
  LName,
  FName,
  Preferred,
  MiddleI,
}: Pick<PatientRow, "LName" | "FName" | "Preferred" | "MiddleI">): string {
  const rest = [Preferred && `'${Preferred}'`, FName, MiddleI].filter(Boolean).join(" ");
  return rest ? `${LName}, ${rest}` : LName;
}

/** "AS" for Anna Sample: until there is a picture. */
export function lettersOf(name: string): string {
  const words = name.match(/[\p{L}\d]+/gu) ?? [];
  const last = words.length > 1 ? words.at(-1) : undefined;
  return [words[0], last].map((word) => word?.[0]?.toUpperCase() ?? "").join("");
}
