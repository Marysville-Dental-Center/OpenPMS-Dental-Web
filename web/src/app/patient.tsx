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
  /** `null`: nobody, as after a patient was merged into another or may not be opened. A patient's page then gives way to the first page. */
  select: (PatNum: number | null) => Promise<void>;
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

export function PatientProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = useLocation({ select: (location) => location.pathname });
  const { isUnsaved, mayLeave } = useSidePanel();
  const here = inAddress(path);
  const [PatNum, setPatNum] = useState(here);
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

  /** On a patient's page the address changes too, and the module stays. */
  const show = useCallback(
    (next: number | null) => {
      take(next);
      const from = inAddress(now.current.path);
      if (from === null || from === next) return;
      // Back would lead to whom one may not see.
      if (next === null) router.history.replace("/");
      else router.history.push(now.current.path.replace(/^\/patients\/\d+/, `/patients/${next}`));
    },
    [router, take],
  );

  const select = useCallback(
    async (next: number | null) => {
      if (next !== now.current.PatNum && inAddress(now.current.path) !== null && !(await mayLeave())) return;
      show(next);
      if (now.current.follows) channel.current?.postMessage({ PatNum: next } satisfies Said);
    },
    [mayLeave, show],
  );

  // A link, the button Back or a bookmark led to another patient.
  useEffect(() => {
    if (here === null || here === now.current.PatNum) return;
    take(here);
    if (now.current.follows) channel.current?.postMessage({ PatNum: here } satisfies Said);
  }, [here, take]);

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
    () => ({ PatNum, recent, follows, setFollows, stay, select }),
    [PatNum, recent, follows, setFollows, stay, select],
  );
  return <Context value={value}>{children}</Context>;
}

export type PatientRow = Schemas["PatientSearchRow"];

/** Who the patients with these numbers are. */
export function usePatients(PatNums: readonly number[]) {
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
