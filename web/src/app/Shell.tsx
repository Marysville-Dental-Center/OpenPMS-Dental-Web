// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands around every page: the header, the patient's header on a patient's pages, lines that say something, the panel.

import { useQueryClient } from "@tanstack/react-query";
import { CatchBoundary, Outlet, useBlocker, useLocation, useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import { readSession, stillActive } from "../api/client";
import { openLive } from "../api/live";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { useKeys } from "../ui/keys";
import { MenuButton } from "../ui/Menu";
import { Bell } from "./Bell";
import { overParts } from "./built";
import { ClinicMenu } from "./clinicHere";
import { useCounts } from "./counts";
import { Dictations } from "./Dictations";
import { takeChange, takePosition } from "./data";
import { useDensity } from "./density";
import { NewMenu, PersonMenu } from "./HeaderMenus";
import { tellHearers } from "./hear";
import { KeysPanel } from "./KeysPanel";
import { Link } from "./Link";
import { Gated, useGate } from "./mayOpen";
import { OverPart } from "./OverPart";
import { PatientHeader } from "./PatientHeader";
import { useSidePanel } from "./panel";
import { usePatient } from "./patient";
import {
  addressFor,
  type Destination,
  destinationAt,
  destinations,
  isBuilt,
  menus,
  nameOfPage,
  openingOf,
  placeAt,
} from "./places";
import { RoomProvider, room, useMeasuredRoom } from "./room";
import { Search } from "./Search";
import { SelectedInWay, SelectedLine } from "./SelectedPatient";
import { loadSelectPatient, SelectPatient } from "./SelectPatient";
import styles from "./Shell.module.css";
import { useSession } from "./session";
import { useBelowTitle } from "./useBelowTitle";
import { narrow, phone, upright, useMedia } from "./useMedia";
import { useScroll } from "./useScroll";
import { useShownWhose } from "./whose";

/** The title says what, and by number whose: browsers keep titles. */
function titleAt(path: string): string {
  const found = placeAt(path);
  if (found) return [nameOfPage(found, path), found.number].filter(Boolean).join(" ");
  return menus.find((name) => `/${name.toLowerCase()}` === path) ?? "Open PMS - Dental";
}

/** Other people's changes, and what the server has to say about the session. */
function useLive() {
  const memory = useQueryClient();
  const { session, endedBy } = useSession();
  const [isConnected, setConnected] = useState(true);
  const [isEnding, setEnding] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const { SessionId } = session;
  // biome-ignore lint/correctness/useExhaustiveDependencies: one stream for each sign-in
  useEffect(() => {
    let isNew = true;
    const close = openLive({
      connected: setConnected,
      position: (now) => {
        if (isNew) takePosition(memory, now);
        isNew = false;
      },
      change: (event) => {
        takeChange(memory, event);
        tellHearers(event);
      },
      reset: () => {
        isNew = true;
        void memory.invalidateQueries();
      },
      version: ({ Version }) => setVersion(Version),
      session: (now) => {
        if (now.Is === "Ending") setEnding(true);
        else if (now.Is === "Changed") {
          readSession().catch(() => {});
          void memory.invalidateQueries({ queryKey: ["getAuthMe"] });
        } else endedBy(now.EndedReason);
      },
    });
    // The browser may keep a page that was left, to show it again with the button Back. Its stream would stay open, and a browser has only
    // six for one server; and what it shows would be old, or no longer for these eyes.
    const back = ({ persisted }: PageTransitionEvent) => persisted && location.reload();
    window.addEventListener("pagehide", close);
    window.addEventListener("pageshow", back);
    return () => {
      close();
      window.removeEventListener("pagehide", close);
      window.removeEventListener("pageshow", back);
    };
  }, [memory, SessionId, endedBy]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another session has its own end
  useEffect(() => setEnding(false), [SessionId]);
  const stay = () => {
    setEnding(false);
    stillActive().catch(() => setConnected(false));
  };
  return { isConnected, isEnding, version, stay };
}

/** True once the page below is scrolled, if it is so much longer than the window that a smaller header above doesn't change that. */
function useIsScrolled(main: RefObject<HTMLElement | null>, path: string): boolean {
  const [isScrolled, setScrolled] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page begins at its top
  useEffect(() => {
    const element = main.current;
    if (!element) return;
    setScrolled(false);
    const look = () =>
      setScrolled((was) =>
        was ? element.scrollTop > 0 : element.scrollTop > 80 && element.scrollHeight - element.clientHeight > 200,
      );
    element.addEventListener("scroll", look, { passive: true });
    return () => element.removeEventListener("scroll", look);
  }, [main, path]);
  return isScrolled;
}

/** The ways at the top: links, so that Ctrl and the middle button open another tab. */
function Ways({
  now,
  addressOf,
  onGo,
  few,
  showsWho = false,
}: {
  now: Destination["name"] | undefined;
  /** Nothing where one first has to choose a patient. */
  addressOf: (way: Destination) => string | null;
  onGo: (way: Destination) => void;
  /** So many stand there, the rest behind "More". */
  few?: number | undefined;
  /** The page isn't a patient's. */
  showsWho?: boolean;
}) {
  const counts = useCounts();
  const rest = few === undefined ? [] : destinations.slice(few);
  const inRest = rest.reduce((sum, way) => sum + (counts.get(way.place) ?? 0), 0);
  return (
    <nav aria-label="Main" className={styles.ways} data-foot="">
      {destinations.slice(0, few).map((way, at) => {
        const address = addressOf(way);
        const inside = (
          <>
            <Icon name={way.icon} size="large" />
            <span className={styles.words}>
              {way.name}
              {/* The selected patient is never further away than this, also on pages that aren't theirs. */}
              {way.name === "Patients" && showsWho && <SelectedInWay />}
            </span>
            {counts.has(way.place) && <span className={styles.count}>{counts.get(way.place)}</span>}
          </>
        );
        const shared = {
          className: styles.way,
          "aria-keyshortcuts": `Alt+${at + 1}`,
          "aria-current": way.name === now ? ("page" as const) : undefined,
        };
        return address ? (
          <Link key={way.name} to={address} {...shared}>
            {inside}
          </Link>
        ) : (
          <button key={way.name} type="button" onClick={() => onGo(way)} {...shared}>
            {inside}
          </button>
        );
      })}
      {rest.length > 0 && (
        <MenuButton
          kind="onHeader"
          entries={rest.map((way) => ({
            text: counts.has(way.place) ? `${way.name} (${counts.get(way.place)})` : way.name,
            icon: way.icon,
            keys: `Alt+${destinations.indexOf(way) + 1}`,
            onSelect: () => onGo(way),
          }))}
        >
          {`${rest.find((way) => way.name === now)?.name ?? "More"}${inRest > 0 ? ` (${inRest})` : ""}`}
        </MenuButton>
      )}
    </nav>
  );
}

const Tooth = () => (
  <svg viewBox="0 0 26 26" aria-hidden="true" focusable="false">
    <path d="M13 3c-2.6-1.8-8.5-1.7-9 4.2-.3 4 1.7 5.6 2.3 9.3.4 2.7.9 6.5 2.7 6.5 2 0 1.4-6.5 4-6.5s2 6.5 4 6.5c1.8 0 2.3-3.8 2.7-6.5.6-3.7 2.6-5.3 2.3-9.3C21.5 1.3 15.6 1.2 13 3z" />
  </svg>
);

export function Shell() {
  const router = useRouter();
  const path = useLocation({ select: (location) => location.pathname });
  const { lock, session } = useSession();
  const { PatNum } = usePatient();
  const { panel, open, isAnythingTyped, mayLeave, mayEnd } = useSidePanel();
  const search = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLElement>(null);
  const { isConnected, isEnding, version, stay } = useLive();
  const isNarrow = useMedia(narrow);
  const isUpright = useMedia(upright);
  const isPhone = useMedia(phone);
  const top = useRef<HTMLElement>(null);
  const space = useMeasuredRoom(top, isPhone ? room.least : isNarrow ? room.little : room.whole, useDensity());
  const isScrolled = useIsScrolled(main, path);
  const whose = useShownWhose();
  const inAddress = /^\/patients\/(\d+)(\/|$)/.exec(path)?.[1];
  const gate = useGate(path);
  // Who isn't let in has no header: it would show who it is.
  const ofPatient =
    gate.is !== "open" ? undefined : inAddress ? Number(inAddress) : whose?.tab ? whose.PatNum : undefined;
  const now = ofPatient || inAddress ? "Patients" : destinationAt(path);
  /** On a patient's own page the patient's header says who it is, also where one isn't let in and it says nothing. */
  const showsWho = !ofPatient && !inAddress;

  useScroll(main);
  const over = useRef<HTMLDivElement>(null);
  useBelowTitle(main, over);
  useBlocker({
    // Another day or filter of the same page leaves the panel, and what is typed in it, where it is.
    shouldBlockFn: async ({ current, next }) => current.pathname !== next.pathname && !(await mayLeave(next.pathname)),
    enableBeforeUnload: isAnythingTyped,
  });

  useEffect(() => {
    document.title = titleAt(path);
    // Who uses the keyboard goes on in the new page, unless it has put the cursor somewhere itself.
    const now = document.activeElement;
    if (!main.current?.contains(now) && !now?.closest("[data-panel]")) main.current?.focus({ preventScroll: true });
  }, [path]);

  /** Where one was last under each way: one comes back to the same day of the book, and to the same tab of the patient. */
  const last = useRef<Partial<Record<Destination["name"], string>>>({});
  const href = useLocation({ select: (location) => location.href });
  if (now) last.current[now] = href;

  const addressOf = (way: Destination): string | null => {
    if (way.name !== "Patients") return (way.name !== now && last.current[way.name]) || addressFor(way.place);
    if (now !== "Patients" && PatNum !== null) {
      const before = last.current.Patients;
      if (before?.startsWith(`/patients/${PatNum}/`)) return before;
      // Somebody else's page, without what was chosen there.
      const tab = before?.split("?", 1)[0]?.match(/^\/patients\/\d+(\/[a-z-]+)$/)?.[1];
      return tab ? `/patients/${PatNum}${tab}` : openingOf(PatNum);
    }
    return isBuilt(way.place) ? addressFor(way.place) : null;
  };
  const selectPatient = (then?: (PatNum: number) => void) =>
    void open(<SelectPatient key={Date.now()} {...(then && { onSelect: then })} />);
  const go = (way: Destination) => {
    const address = addressOf(way);
    if (address) router.history.push(address);
    // Without a patient there is nothing to show. Choose one, then it opens.
    else if (ofPatient) selectPatient();
    else selectPatient((chosen) => router.history.push(openingOf(chosen)));
  };
  useEffect(() => {
    const soon = setTimeout(loadSelectPatient, 1500);
    return () => clearTimeout(soon);
  }, []);
  const help = () => void open(<KeysPanel />, { name: "keys" });

  useKeys(
    [
      { keys: "Ctrl+P", does: "Select Patient", run: () => selectPatient() },
      { keys: "F2", does: "Select Patient", run: () => selectPatient() },
      { keys: "Ctrl+K", does: "Search", run: () => search.current?.focus() },
      ...destinations.map((way, at) => ({ keys: `Alt+${at + 1}`, does: way.name, run: () => go(way) })),
      { keys: "Ctrl+Alt+L", does: "Lock, or switch user", run: lock },
      { keys: "?", does: "Help for this page, and its keys", run: help },
    ],
    "below",
  );

  return (
    <div className={styles.shell}>
      <a href="#page" className={styles.skip}>
        Skip to the page
      </a>
      <RoomProvider value={space}>
        <header ref={top} className={styles.top} data-room={space}>
          <Link to="/" className={styles.brand} aria-label="Open PMS">
            <Tooth />
            <span className={styles.brandName}>Open PMS</span>
          </Link>
          {!isUpright && (
            <Ways
              now={now}
              addressOf={addressOf}
              onGo={go}
              few={space >= room.fewest ? 2 : space >= room.little ? 3 : undefined}
              showsWho={showsWho}
            />
          )}
          <Search ref={search} />
          <NewMenu isNarrow={space >= room.little} />
          <div className={styles.side}>
            <ClinicMenu />
            <Dictations />
            <Bell />
            <Link
              to="/setup"
              className={styles.part}
              aria-label="Setup"
              title="Setup"
              aria-current={/^\/(setup|lists|tools)(\/|$)/.test(path) ? "page" : undefined}
            >
              <Icon name="settings" />
            </Link>
            <PersonMenu onHelp={help} />
          </div>
        </header>
      </RoomProvider>
      {isUpright && <Ways now={now} addressOf={addressOf} onGo={go} />}
      {ofPatient && (
        <PatientHeader
          PatNum={ofPatient}
          tab={inAddress ? undefined : (whose?.tab ?? undefined)}
          isScrolled={isScrolled}
          onSelectPatient={() => selectPatient()}
        />
      )}
      {isUpright && showsWho && <SelectedLine onSelectPatient={() => selectPatient()} />}
      <div className={styles.bars}>
        {!isConnected && (
          <Bar kind="warning" actions={path !== "/offline" && <Link to="/offline">Schedule copy</Link>}>
            What other people change may not show right now. It connects again by itself.
          </Bar>
        )}
        {session.ReadingOnly && (
          <Bar kind="info">Looking only: nothing can be saved here right now. Save in the Windows app.</Bar>
        )}
        {isEnding && (
          <Bar kind="warning" actions={<Button onPress={stay}>Stay signed in</Button>}>
            Nobody has used this page for a while. You will be logged off in a minute.
          </Bar>
        )}
        {version && (
          <Bar
            kind="info"
            actions={<Button onPress={() => void mayEnd().then((may) => may && location.reload())}>Load it now</Button>}
          >
            A new version is ready.
          </Bar>
        )}
      </div>
      <main id="page" ref={main} tabIndex={-1} className={styles.page}>
        <Gated gate={gate} onSelectPatient={() => selectPatient()}>
          <Outlet />
        </Gated>
      </main>
      {panel}
      <div ref={over} className={styles.over}>
        {overParts.ids.map((id) => {
          const Part = overParts.get(id);
          return (
            Part && (
              // One that fails is not there; it must not take the page with it.
              <CatchBoundary key={id} getResetKey={() => id} errorComponent={() => null}>
                <OverPart part={Part} />
              </CatchBoundary>
            )
          );
        })}
      </div>
    </div>
  );
}
