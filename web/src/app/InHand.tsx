// SPDX-License-Identifier: AGPL-3.0-or-later
// "Hand to patient" and "Give back": as long as this is there, the browser shows what is in it and nothing else of Open PMS, in no tab. The
// way back is a sign-in of the staff. The web server holds the session meanwhile: it answers one of the saves
// that the patient may do and the reads that were named with them, and nothing else. All that a page reads by itself rests so long (api/client.ts).
import { useBlocker } from "@tanstack/react-router";
import { type ReactNode, type Ref, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError, type HandedSaves, handOver, moreTime, type Named, readSession, type Session } from "../api/client";
import { Bar } from "../ui/Bar";
import { type Blocked, Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { type KeyBinding, useKeys } from "../ui/keys";
import { NoteHelp } from "../ui/noteHelp";
import { serverNow } from "./clock";
import { asking, take, useHand } from "./hand";
import styles from "./InHand.module.css";
import { useTell } from "./notice";
import { useSidePanel } from "./panel";
import { troubleOf } from "./problems";
import { useSession } from "./session";

const noKeys: readonly KeyBinding[] = [];

/** The web server ends it then, whatever is done with it, unless it says another time itself (`HandEndsAt`). */
const longest = 30 * 60_000;
/** So long before that the patient reads it, and once more when it is nearly over. */
const warned = 5 * 60_000;
const warnedAgain = 2 * 60_000;

export interface HandFrameProps {
  /** What it is, for those who hear the page: "Your treatment plan". */
  title: string;
  /** In the line at the top: the practice, and who it is for. */
  practice: string;
  about?: string | undefined;
  onBack: () => void;
  children: ReactNode;
  /** One friendly line above everything. */
  notice?: string | undefined;
  /** What can be done about that: buttons. */
  noticeActions?: ReactNode;
}

/** How it looks. By itself it holds nobody. */
export function HandFrame({
  title,
  practice,
  about,
  onBack,
  children,
  notice,
  noticeActions,
  box,
}: HandFrameProps & { box?: Ref<HTMLDialogElement> }) {
  const id = useId();
  return (
    <dialog
      ref={box}
      className={styles.frame}
      aria-labelledby={id}
      // Escape leads nowhere.
      onCancel={(event) => event.preventDefault()}
    >
      <header className={styles.head}>
        <strong>{practice}</strong>
        {about && <span>{about}</span>}
        <Button kind="calling" onPress={onBack}>
          Give back
        </Button>
      </header>
      <div className={styles.body}>
        <div role="status">
          {notice && (
            <Bar kind="info" actions={noticeActions}>
              {notice}
            </Bar>
          )}
        </div>
        <h1 id={id}>{title}</h1>
        <NoteHelp value={null}>{children}</NoteHelp>
      </div>
    </dialog>
  );
}

/** What the button **Hand to patient** says: nothing when it can be done. */
export const handOverBlocked = ({ CanHandOver }: Pick<Session, "CanHandOver">): Blocked =>
  CanHandOver ? {} : { why: "This comes with a later version of the web server." };

/**
 * `{isHanded && <InHand ... onBack={() => setHanded(false)}>...</InHand>}`. Set `isDone` when the patient has done all there is to do: the session
 * ends at once, and the page says thank you. `onBack` is called when it ends; what is below it then waits for the staff's sign-in.
 *
 * Nothing of it shows before the web server holds the session. When it doesn't, the staff reads why, and `onBack` is called.
 */
export function InHand(props: InHandProps) {
  const { session } = useSession();
  const tell = useTell();
  const [isHeld, setHeld] = useState(false);
  const last = useRef(props);
  last.current = props;
  const asked = useRef<Promise<void> | null>(null);
  // As it was when the button was pressed.
  const [canHold] = useState(session.CanHandOver === true);
  useEffect(() => {
    let isHere = true;
    const stop = asking();
    // Asked once, also where React looks twice.
    asked.current ??= canHold
      ? handOver(last.current.saves, last.current.reads)
      : Promise.reject(new Error("The web server can't hold it."));
    asked.current.then(
      () => isHere && setHeld(true),
      (error: unknown) => {
        if (!isHere) return;
        if (canHold) {
          // No answer: whether the web server holds it only it knows, and if it does, the cover comes.
          if (!(error instanceof ApiError) || error.status >= 500) readSession().catch(() => {});
          const { title, text } = troubleOf(error);
          tell({ kind: "danger", text: `It wasn't handed over. ${title}. ${text}` });
        }
        last.current.onBack();
      },
    );
    return () => {
      isHere = false;
      stop();
    };
  }, [canHold, tell]);
  return isHeld ? <Held {...props} /> : null;
}

export interface InHandProps extends HandFrameProps {
  /** What the patient may do, one of these and once: `[{ Operation: "signTreatPlan", Path: { TreatPlanNum } }]`. Five at most (`mostHanded`). */
  saves: HandedSaves;
  /** What the children read, just as they ask it: twenty at most. All else they show is given to them. */
  reads?: readonly Named[];
  isDone?: boolean;
}

const lateWords = "Please finish within five minutes. If you need more time, our staff will gladly open this again.";
const lastWords = "Your time is nearly over. Please finish within two minutes.";

/**
 * How near the end is, and the end itself. By the clock and not by counting, as a tablet that sleeps counts nothing; by the server's clock where it
 * is known. Otherwise the time that the patient was given more is added to the usual one, for which no clock has to be right.
 */
function useLate({ HandEndsAt }: Session, onEnd: () => void): "late" | "last" | null {
  const [late, setLate] = useState<"late" | "last" | null>(null);
  const [began] = useState(() => ({ at: Date.now(), end: Date.parse(HandEndsAt ?? "") }));
  const last = useRef({ onEnd, HandEndsAt });
  last.current = { onEnd, HandEndsAt };
  const look = useCallback(() => {
    const end = Date.parse(last.current.HandEndsAt ?? "");
    const now = serverNow();
    const isTold = now !== null && !Number.isNaN(end);
    const left = isTold ? end - now : began.at + longest + (end - began.end || 0) - Date.now();
    setLate(left <= warnedAgain ? "last" : left <= warned ? "late" : null);
    if (left <= 0) last.current.onEnd();
  }, [began]);
  useEffect(() => {
    const timer = setInterval(look, 5_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [look]);
  // More time was given: what was said about the end is no longer so.
  // biome-ignore lint/correctness/useExhaustiveDependencies: for another end
  useEffect(look, [look, HandEndsAt]);
  return late;
}

/** Only when it is nearly over, so that nobody presses it by habit, and only as long as the web server gives any. */
function MoreTime() {
  const [isBusy, setBusy] = useState(false);
  const [isRefused, setRefused] = useState(false);
  const more = async () => {
    setBusy(true);
    setRefused(false);
    await moreTime().catch(() => setRefused(true));
    setBusy(false);
  };
  return (
    <>
      {isRefused && <span>That didn't work. Our staff will gladly open this again.</span>}
      <Button busy={isBusy} onPress={() => void more()}>
        I need more time
      </Button>
    </>
  );
}

function Held({ isDone = false, onBack, saves: _, reads: __, children, ...frame }: InHandProps) {
  const { giveBack, session } = useSession();
  const { isUnsaved } = useSidePanel();
  /** The patient wants to give it back, and something isn't saved. */
  const [isAsked, setAsked] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  const isBack = useRef(false);
  const back = useRef(() => {});
  back.current = () => {
    if (isBack.current) return;
    isBack.current = true;
    giveBack();
    onBack();
  };
  useKeys(noKeys, "closed");
  // Neither the button Back nor an address of the page leads away. Leaving the page altogether ends the session when it comes again.
  useBlocker({ shouldBlockFn: () => !isBack.current, enableBeforeUnload: () => !isBack.current });
  useLayoutEffect(() => {
    const letGo = take();
    const element = box.current;
    element?.showModal();
    // Without the browser's own bars, where it can. It says itself how one comes out of it, and nothing is lost by that.
    document.documentElement.requestFullscreen?.()?.catch(() => {});
    return () => {
      element?.close();
      letGo();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (isDone) back.current();
  }, [isDone]);
  const late = useLate(session, () => back.current());
  // The session ended by itself, and somebody of the staff has signed in since, here or in another tab: nobody holds it any more.
  const hand = useHand();
  const wasHeld = useRef(false);
  useEffect(() => {
    if (hand === "here") wasHeld.current = true;
    else if (hand !== "elsewhere" && wasHeld.current && !isBack.current) {
      isBack.current = true;
      onBack();
    }
  }, [hand, onBack]);
  // Beside the page and not in it: all of the page is hidden meanwhile, also what may come up over it.
  return createPortal(
    <HandFrame
      {...frame}
      notice={late === "last" ? lastWords : late === "late" ? lateWords : undefined}
      noticeActions={late === "last" && session.CanExtendHand && <MoreTime />}
      box={box}
      onBack={() => (isUnsaved() ? setAsked(true) : back.current())}
    >
      {children}
      {/* In here, as all questions of the staff's page are hidden with it. */}
      {isAsked && (
        <Dialog
          title="Go back to the form?"
          onClose={() => setAsked(false)}
          buttons={
            <>
              <Button kind="primary" isFirst onPress={() => setAsked(false)}>
                Go back to the form
              </Button>
              <Button onPress={() => back.current()}>Give back anyway</Button>
            </>
          }
        >
          Your answers aren't saved yet.
        </Dialog>
      )}
    </HandFrame>,
    document.body,
  );
}
