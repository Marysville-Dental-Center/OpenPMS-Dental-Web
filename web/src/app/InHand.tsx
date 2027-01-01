// SPDX-License-Identifier: AGPL-3.0-or-later
// "Hand to patient" and "Give back": as long as this is there, the browser shows what is in it and nothing else of Open PMS, in no tab. The
// way back is a sign-in of the staff. What the patient has to do is done with the session of whoever handed it over, and with the last
// thing that session ends.
import { useBlocker } from "@tanstack/react-router";
import { type ReactNode, type Ref, useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "../ui/Button";
import { type KeyBinding, useKeys } from "../ui/keys";
import { take, useHand } from "./hand";
import styles from "./InHand.module.css";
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

/**
 * `{isHanded && <InHand ... onBack={() => setHanded(false)}>...</InHand>}`. Set `isDone` when the patient has done all there is to do: the session
 * ends at once, and the page says thank you. `onBack` is called when it ends; what is below it then waits for the staff's sign-in.
 */
export function InHand({ isDone = false, onBack, ...frame }: HandFrameProps & { isDone?: boolean }) {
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
    else if (hand === null && wasHeld.current && !isBack.current) {
      isBack.current = true;
      onBack();
    }
  }, [hand, onBack]);
  // Beside the page and not in it: all of the page is hidden meanwhile, also what may come up over it.
  return createPortal(<HandFrame {...frame} box={box} onBack={() => back.current()} />, document.body);
}
