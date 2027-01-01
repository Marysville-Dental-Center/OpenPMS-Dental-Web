// SPDX-License-Identifier: AGPL-3.0-or-later
// "Hand to patient" and "Give back": as long as this is there, the browser shows what is in it and nothing else of Open PMS, in no tab. The
// way back is a sign-in of the staff. The web server holds the session meanwhile: it answers the one save that the
// patient is to do and the reads that were named with it, and nothing else. All that a page reads by itself rests so long (api/client.ts).
import { useBlocker } from "@tanstack/react-router";
import { type ReactNode, type Ref, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ApiError, handOver, type Named, readSession, type Session } from "../api/client";
import { type Blocked, Button } from "../ui/Button";
import { type KeyBinding, useKeys } from "../ui/keys";
import { asking, take, useHand } from "./hand";
import styles from "./InHand.module.css";
import { useTell } from "./notice";
import { troubleOf } from "./problems";
import { useSession } from "./session";

const noKeys: readonly KeyBinding[] = [];

export interface HandFrameProps {
  /** What it is, for those who hear the page: "Your treatment plan". */
  title: string;
  /** In the line at the top: the practice, and who it is for. */
  practice: string;
  about?: string | undefined;
  onBack: () => void;
  children: ReactNode;
}

/** How it looks. By itself it holds nobody. */
export function HandFrame({
  title,
  practice,
  about,
  onBack,
  children,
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
        <h1 id={id}>{title}</h1>
        {children}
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
      ? handOver(last.current.save, last.current.reads)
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
  /** What the patient may do, once: `{ Operation: "signTreatPlan", Path: { TreatPlanNum } }`. */
  save: Named;
  /** What the children read, just as they ask it: twenty at most. All else they show is given to them. */
  reads?: readonly Named[];
  isDone?: boolean;
}

function Held({ isDone = false, onBack, save: _, reads: __, ...frame }: InHandProps) {
  const { giveBack } = useSession();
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
  return createPortal(<HandFrame {...frame} box={box} onBack={() => back.current()} />, document.body);
}
