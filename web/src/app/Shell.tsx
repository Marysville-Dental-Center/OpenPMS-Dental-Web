// SPDX-License-Identifier: AGPL-3.0-or-later
// What stands around every page: menus and search at the top, the modules at the side, the patient, the panel.
import { useQueryClient } from "@tanstack/react-query";
import { Outlet, useBlocker, useLocation, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { readSession, stillActive } from "../api/client";
import { openLive } from "../api/live";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { useKeys } from "../ui/keys";
import { MenuButton } from "../ui/Menu";
import { takeChange } from "./data";
import { type Density, setDensity, useDensity } from "./density";
import { KeysPanel } from "./KeysPanel";
import { Link } from "./Link";
import { PatientBar } from "./PatientBar";
import { useSidePanel } from "./panel";
import { usePatient } from "./patient";
import { addressFor, type Module, menus, modules, nameOfPage, placeAt } from "./places";
import { Search } from "./Search";
import { SelectPatient } from "./SelectPatient";
import styles from "./Shell.module.css";
import { useSession } from "./session";
import { useScroll } from "./useScroll";

const densities: readonly (readonly [Density, string])[] = [
  ["dense", "Small rows, for the mouse"],
  ["normal", "Larger rows"],
  ["touch", "Large rows, for a tablet"],
];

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
    let series: string | null = null;
    const close = openLive({
      connected: setConnected,
      position: (now) => {
        series = now.Series;
        // What was read before the stream began may have changed in between.
        if (isNew)
          void memory.invalidateQueries({
            predicate: ({ meta, state }) => meta !== undefined && state.dataUpdatedAt > 0,
          });
        isNew = false;
      },
      change: (event) => takeChange(memory, event, series),
      reset: () => void memory.invalidateQueries(),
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

export function Shell() {
  const router = useRouter();
  const path = useLocation({ select: (location) => location.pathname });
  const { session, lock, logOff } = useSession();
  const { PatNum } = usePatient();
  const { panel, open, isUnsaved, mayLeave } = useSidePanel();
  const density = useDensity();
  const search = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLElement>(null);
  const { isConnected, isEnding, version, stay } = useLive();
  const area = placeAt(path)?.place.area;

  useScroll(main);
  useBlocker({ shouldBlockFn: async () => !(await mayLeave()), enableBeforeUnload: isUnsaved });

  useEffect(() => {
    document.title = titleAt(path);
    // Who uses the keyboard goes on in the new page, unless it has put the cursor somewhere itself.
    const now = document.activeElement;
    if (!main.current?.contains(now) && !now?.closest("aside")) main.current?.focus({ preventScroll: true });
  }, [path]);

  /** Where one was in the appointment book and in Manage: one comes back to the same day. */
  const last = useRef<Partial<Record<string, string>>>({});
  const href = useLocation({ select: (location) => location.href });
  if (area && !href.startsWith("/patients/")) last.current[area] = href;

  const addressOf = (module: Module): string | null => {
    const address = addressFor(module.place, "", PatNum);
    if (address?.startsWith("/where/")) return null;
    return (module.name !== area && last.current[module.name]) || address;
  };
  const selectPatient = (then?: (PatNum: number) => void) =>
    void open(<SelectPatient key={Date.now()} {...(then && { onSelect: then })} />);
  const openModule = (module: Module) => {
    const address = addressOf(module);
    if (address) router.history.push(address);
    // Without a patient there is nothing to show. Choose one, then it opens.
    else selectPatient((chosen) => router.history.push(addressFor(module.place, "", chosen) ?? "/"));
  };

  useKeys([
    { keys: "Ctrl+P", does: "Select Patient", run: () => selectPatient() },
    { keys: "F2", does: "Select Patient", run: () => selectPatient() },
    { keys: "Ctrl+K", does: "Search", run: () => search.current?.focus() },
    ...modules.map((module, at) => ({ keys: `Alt+${at + 1}`, does: module.name, run: () => openModule(module) })),
    { keys: "Ctrl+Alt+L", does: "Lock, or switch user", run: lock },
    { keys: "?", does: "Help for this page, and its keys", run: () => void open(<KeysPanel />, { name: "keys" }) },
  ]);

  return (
    <div className={styles.shell}>
      <a href="#page" className={styles.skip}>
        Skip to the page
      </a>
      <header className={styles.top}>
        <nav aria-label="Menus" className={styles.menus}>
          {menus
            .filter((name) => name !== "File")
            .map((name) => (
              <Link
                key={name}
                to={`/${name.toLowerCase()}`}
                className={styles.part}
                aria-current={path === `/${name.toLowerCase()}` ? "page" : undefined}
              >
                {name}
              </Link>
            ))}
        </nav>
        <Search ref={search} />
        <div className={styles.side}>
          <Link to="/tasks" className={styles.part} title="Tasks">
            <Icon name="tasks" />
            <span className={styles.words}>Tasks</span>
          </Link>
          <Link to="/alerts" className={styles.part} title="Alerts">
            <Icon name="alert" />
            <span className={styles.words}>Alerts</span>
          </Link>
          <Button kind="subtle" icon="question" iconOnly onPress={() => void open(<KeysPanel />, { name: "keys" })}>
            Help for this page
          </Button>
          <MenuButton
            kind="subtle"
            icon="person"
            entries={[
              { text: "My settings", icon: "settings", onSelect: () => router.history.push("/me") },
              { text: "This computer", onSelect: () => router.history.push("/setup/this-computer") },
              { text: "The old File menu", onSelect: () => router.history.push("/file") },
              "line",
              ...densities.map(([name, text]) => ({
                text,
                isChecked: density === name,
                onSelect: () => setDensity(name),
              })),
              "line",
              {
                text: session.Workstation.IsShared ? "Switch user" : "Lock",
                icon: "lock",
                keys: "Ctrl+Alt+L",
                onSelect: lock,
              },
              { text: "Log Off", icon: "signOut", onSelect: () => void mayLeave().then((may) => may && logOff()) },
            ]}
          >
            {session.User.UserName}
          </MenuButton>
        </div>
      </header>
      <nav aria-label="Modules" className={styles.modules}>
        {modules.map((module, at) => {
          const isHere = module.name === area;
          const address = addressOf(module);
          const inside = (
            <>
              <Icon name={isHere ? `${module.icon}Filled` : module.icon} size="large" />
              <span className={styles.name}>{module.name}</span>
              {module.short !== module.name && (
                <span className={styles.short} aria-hidden="true">
                  {module.short}
                </span>
              )}
            </>
          );
          const shared = {
            className: styles.module,
            "aria-keyshortcuts": `Alt+${at + 1}`,
            "aria-current": isHere ? ("page" as const) : undefined,
          };
          return address ? (
            <Link key={module.name} to={address} {...shared}>
              {inside}
            </Link>
          ) : (
            <button key={module.name} type="button" onClick={() => openModule(module)} {...shared}>
              {inside}
            </button>
          );
        })}
      </nav>
      <PatientBar onSelectPatient={() => selectPatient()} />
      <div className={styles.bars}>
        {!isConnected && (
          <Bar kind="warning">What other people change may not show right now. It connects again by itself.</Bar>
        )}
        {isEnding && (
          <Bar kind="warning" actions={<Button onPress={stay}>Stay signed in</Button>}>
            Nobody has used this page for a while. You will be logged off in a minute.
          </Bar>
        )}
        {version && (
          <Bar
            kind="info"
            actions={
              <Button onPress={() => void mayLeave().then((may) => may && location.reload())}>Load it now</Button>
            }
          >
            A new version is ready.
          </Bar>
        )}
      </div>
      <main id="page" ref={main} tabIndex={-1} className={styles.page}>
        <Outlet />
      </main>
      {panel}
    </div>
  );
}
