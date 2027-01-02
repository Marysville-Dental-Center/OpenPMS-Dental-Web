// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is signed in at this window, and the cover over the page when nobody is.
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { currentSession, onSession, readSession, type Session, signOut, stillActive } from "../api/client";
import { Button } from "../ui/Button";
import { Failed, Loading } from "../ui/States";
import { newMemory } from "./data";
import { backWithStaff, isInHand, noteInHand, useHand } from "./hand";
import { troubleOf } from "./problems";
import { Brand, SignIn } from "./SignIn";
import styles from "./SignIn.module.css";
import { WhosePage } from "./whosePage";

interface Here {
  session: Session;
  /** Covers the page and ends the session. What was typed is still there when the same person comes back. */
  lock: () => void;
  /** A patient had it and gives it back: the session ends, and somebody of the staff signs in before anything else shows. */
  giveBack: () => void;
  /** Ends the session and throws everything away. */
  logOff: () => void;
  /** The server has ended the session, or is about to. */
  endedBy: (reason: string) => void;
}

const Context = createContext<Here | null>(null);

export function useSession(): Here {
  const here = use(Context);
  if (!here) throw new Error("useSession works only for somebody who is signed in");
  return here;
}

const reasons: Record<string, string> = {
  Idle: "You were logged off because nobody used this page for a while.",
  Expired: "You were logged off because the session has reached its end.",
  Restarted: "You were logged off because Open PMS was restarted.",
  Locked: "Locked.",
  Off: "You are logged off.",
  InHand: "Thank you. Please give this back to our staff.",
};
const ended = "You were logged off.";

/** Says to the server that somebody is there, at most once a minute. What the page reads by itself doesn't count. */
function useSigns(isOn: boolean): void {
  const last = useRef(0);
  useEffect(() => {
    if (!isOn) return;
    const sign = () => {
      if (Date.now() - last.current < 60_000) return;
      last.current = Date.now();
      stillActive().catch(() => {
        // The next key or click says it again.
        last.current = 0;
      });
    };
    for (const name of ["pointerdown", "keydown"]) document.addEventListener(name, sign, true);
    return () => {
      for (const name of ["pointerdown", "keydown"]) document.removeEventListener(name, sign, true);
    };
  }, [isOn]);
}

export function SessionGate({ children }: { children: ReactNode }) {
  const session = useSyncExternalStore(onSession, currentSession);
  const [start, setStart] = useState<"asking" | "done" | { error: unknown }>("asking");
  /** Whose page this is. It stays when the session ends, under the cover. */
  const [owner, setOwner] = useState<Session | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  /** Somebody has locked it. The cover is there at once, whether the server has answered or not, and stays until somebody signs in. */
  const [isEnding, setEnding] = useState(false);
  const hand = useHand();

  const begin = useCallback(() => {
    setStart("asking");
    readSession().then(
      (now) => {
        // Loaded anew, or opened in another tab, while a patient had it: that ends the session, whatever address was asked for.
        if (now?.InHand) noteInHand();
        const isHeld = isInHand();
        if (now && isHeld) signOut().catch(() => {});
        setOwner(isHeld ? null : now);
        if (isHeld) setReason("InHand");
        setStart("done");
      },
      (error: unknown) => setStart({ error }),
    );
  }, []);
  useEffect(begin, [begin]);

  const isMine = session !== null && session.User.UserNum === owner?.User.UserNum;
  const isHeld = session?.InHand === true;
  /** What the web server says counts as much as what this browser knows. */
  const isOfPatient = hand === "here" || hand === "elsewhere" || (isHeld && hand === null);
  const isCovered = owner !== null && (isEnding || !isMine || (isOfPatient && hand !== "here"));
  // Whoever touches it, a patient too.
  useSigns(isMine && !isCovered);

  // Somebody may have signed in meanwhile in another tab.
  useEffect(() => {
    if (!isCovered) return;
    const look = () => {
      const now = currentSession();
      if (!document.hidden && (!now || now.InHand) && !isInHand()) readSession().catch(() => {});
    };
    // The staff has it back in another tab: this one's session is the old one.
    if (isHeld && hand === null) look();
    window.addEventListener("focus", look);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", look);
    };
  }, [isCovered, isHeld, hand]);

  const end = useCallback((why: string) => {
    setReason(why);
    setEnding(true);
    // The cover comes at once, also when the server can't be told. Then the session ends there by itself.
    signOut().then(
      // From now on the page knows by itself that nobody is signed in, also when somebody does it in another tab.
      () => setEnding(false),
      () => setReason("This page is covered, but the server could not be told. Close the browser when you leave."),
    );
  }, []);
  // What somebody did here says more than what the server calls it.
  const endedBy = useCallback((why: string) => setReason((before) => before ?? why), []);
  const lock = useCallback(() => end("Locked"), [end]);
  const giveBack = useCallback(() => end("InHand"), [end]);
  const logOff = useCallback(() => {
    setOwner(null);
    end("Off");
  }, [end]);

  const shown = isMine ? session : owner;
  const here = useMemo(
    () => shown && { session: shown, lock, giveBack, logOff, endedBy },
    [shown, lock, giveBack, logOff, endedBy],
  );
  const signedIn = (now: Session) => {
    backWithStaff();
    setReason(null);
    setEnding(false);
    setOwner(now);
  };

  const why = isOfPatient
    ? reasons.InHand
    : reason === null
      ? undefined
      : (reasons[reason] ?? (reason.includes(" ") ? reason : ended));

  if (start === "asking")
    return (
      <main className={styles.screen}>
        <Loading>Open PMS is starting</Loading>
      </main>
    );
  if (start !== "done") {
    const trouble = troubleOf(start.error);
    return (
      <main className={styles.screen}>
        <div className={styles.box}>
          <Brand />
          <Failed title={trouble.title} request={trouble.request} onRetry={begin}>
            <p>{trouble.text}</p>
          </Failed>
        </div>
      </main>
    );
  }
  return (
    <>
      {here && (
        // The page under the cover keeps what was typed, and shows and reads nothing.
        <div key={here.session.User.UserNum} className={styles.page} hidden={isCovered || isOfPatient}>
          <Memory>
            <WhosePage value={here.session.User.UserNum}>
              <Context value={here}>{children}</Context>
            </WhosePage>
          </Memory>
        </div>
      )}
      {!owner && (
        <SignIn
          reason={why}
          asksWindows={reason === null && !isOfPatient}
          isForStaff={isOfPatient}
          onSignedIn={signedIn}
        />
      )}
      {isCovered && (
        <Cover>
          {session && !isOfPatient && !isEnding ? (
            <main className={styles.screen}>
              <div className={styles.box}>
                <Brand />
                <p>
                  <strong>{session.User.UserName}</strong> is signed in now. This page belonged to {owner.User.UserName}
                  .
                </p>
                <Button kind="primary" onPress={() => signedIn(session)}>
                  {`Go on as ${session.User.UserName}`}
                </Button>
              </div>
            </main>
          ) : (
            <SignIn
              reason={why ?? ended}
              last={owner.User}
              asksWindows={reason === null && !isOfPatient}
              isForStaff={isOfPatient}
              onSignedIn={signedIn}
            />
          )}
        </Cover>
      )}
    </>
  );
}

/** Not with the frame, which is to stand at once. The cover stands without it too. */
const RecordingSign = lazy(() =>
  import("./dictation/Sign").then(
    (sign) => ({ default: sign.RecordingSign }),
    () => ({ default: () => null }),
  ),
);

/** Lies over everything, also over a question that is open under it. */
function Cover({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={box} className={styles.cover} aria-label="Sign in" onCancel={(event) => event.preventDefault()}>
      <Suspense>
        <RecordingSign isCover />
      </Suspense>
      {children}
    </dialog>
  );
}

/** The answers of the API that one person has read. */
function Memory({ children }: { children: ReactNode }) {
  const [memory] = useState(newMemory);
  useEffect(() => () => memory.clear(), [memory]);
  return <QueryClientProvider client={memory}>{children}</QueryClientProvider>;
}
