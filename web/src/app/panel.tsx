// SPDX-License-Identifier: AGPL-3.0-or-later
// The one panel at the right side, and what isn't saved yet.

import { useLocation, useRouter } from "@tanstack/react-router";
import {
  createContext,
  Fragment,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAsk } from "../ui/Dialog";
import { PanelEnd } from "../ui/Panel";
import { WrongFields, WrongFieldsOf } from "../ui/wrong";

export interface Opening {
  /** What it shows: "procedure 4471". Opening the same again leaves it as it is, with what was typed. */
  name?: string;
  /** When it closes, the panel from before opens again: a procedure opened from an appointment. */
  comesBack?: boolean;
  /** It belongs to the form on the page, as one split does to a payment: what isn't saved there stays, and nobody is asked about it. */
  keepsPage?: boolean;
  /** It shows something beside whatever page one goes to, as a dashboard of the patient does. Nothing is typed in it. */
  staysOpen?: boolean;
}

interface SidePanel {
  /** What is open. */
  panel: ReactNode;
  /**
   * Opens a panel in place of the one that is there. Asks first when something in that one isn't saved. It belongs to the page: on another
   * one it closes. Who wants both goes to the page first and opens the panel then.
   */
  open: (panel: ReactNode, opening?: Opening) => Promise<boolean>;
  close: () => void;
  /** Whether something anywhere on the page isn't saved. */
  isUnsaved: () => boolean;
  /** Asks, if something isn't saved, whether to leave it. Going `to` an address within a form's own pages leaves nothing. */
  mayLeave: (to?: string) => Promise<boolean>;
  note: (form: object, isUnsaved: boolean, at?: Place) => void;
  /** Leaves what isn't saved, without a question: closes the panel, or goes back from the page. Who calls it has asked. */
  giveUp: (isInPanel: boolean) => void;
}
interface Place {
  within?: string | undefined;
  /** The form is in the panel, not on the page. */
  isInPanel?: boolean;
  /** It was sent, and no answer came (doubt.tsx). */
  isInDoubt?: boolean;
}

const Context = createContext<SidePanel | null>(null);
const InPanel = createContext(false);
/** Whether this stands in the panel, and not on the page. */
export const useIsInPanel = (): boolean => use(InPanel);

export function useSidePanel(): SidePanel {
  const panel = use(Context);
  if (!panel) throw new Error("useSidePanel needs a SidePanelProvider around it");
  return panel;
}

/** `mayLeave` for what may also stand where there is no frame any more, because the frame itself failed. */
export function useMayLeave(): () => Promise<boolean> {
  return use(Context)?.mayLeave ?? (() => Promise.resolve(true));
}

/**
 * A form says whether it has something that isn't saved. Nobody leaves it then without being asked. One form on several pages says under
 * which address they are (`within: "/setup/preferences"`): from one to the other nobody is asked.
 */
export function useUnsaved(isUnsaved: boolean, { within }: { within?: string } = {}): void {
  const { note } = useSidePanel();
  const isInPanel = use(InPanel);
  const form = useRef({});
  useLayoutEffect(() => {
    const own = form.current;
    note(own, isUnsaved, { within, isInPanel });
    return () => note(own, false);
  }, [isUnsaved, note, within, isInPanel]);
}

/** Without that one, wherever it stands. */
const without = (shown: Shown | null, number: number): Shown | null =>
  shown === null || shown.number === number
    ? (shown?.before ?? null)
    : { ...shown, before: without(shown.before, number) };

/** The first one that may be there on this page. */
const onPage = (shown: Shown, path: string): Shown | null =>
  shown.path === null || shown.path === path ? shown : shown.before && onPage(shown.before, path);

const isWithin = (to: string, within: string | undefined): boolean =>
  within !== undefined && (to === within || to.startsWith(`${within}/`));

const unsaved = {
  title: "Leave without saving?",
  text: "What you changed isn't saved yet.",
  yes: "Leave without saving",
  no: "Stay",
};
const inDoubt = {
  title: "Leave without an answer?",
  text: "What you saved here may be saved already. Look whether it is there before you enter it again.",
  yes: "Leave",
  no: "Stay",
  isCareful: true,
};

interface Shown {
  number: number;
  panel: ReactNode;
  name: string | undefined;
  before: Shown | null;
  /** The page it belongs to. Null: it stays from page to page. */
  path: string | null;
}

export function SidePanelProvider({ children }: { children: ReactNode }) {
  const ask = useAsk();
  const router = useRouter();
  const path = useLocation({ select: (location) => location.pathname });
  const [shown, setShown] = useState<Shown | null>(null);
  const now = useRef(shown);
  const show = useCallback((next: Shown | null) => {
    now.current = next;
    setShown(next);
  }, []);
  const forms = useRef(new Map<object, Place>());
  const count = useRef(0);
  /** What can't be read, in each panel that is open and on the page. */
  const fields = useRef(new Map<number, WrongFields>());
  const [onPageFields] = useState(() => new WrongFields(() => fields.current.get(now.current?.number ?? 0) ?? null));

  const isUnsaved = useCallback(() => forms.current.size > 0, []);
  const mayLose = useCallback(
    async (isLost: (place: Place) => boolean) => {
      const lost = [...forms.current.values()].filter(isLost);
      if (lost.length === 0) return true;
      return ask(lost.some(({ isInDoubt }) => isInDoubt) ? inDoubt : unsaved);
    },
    [ask],
  );
  const mayLeave = useCallback(
    (to?: string) => mayLose(({ within }) => to === undefined || !isWithin(to, within)),
    [mayLose],
  );
  const note = useCallback((form: object, is: boolean, at: Place = {}) => {
    if (is) forms.current.set(form, at);
    else forms.current.delete(form);
  }, []);
  const close = useCallback(() => {
    // At once: who saves, closes and goes on to another page isn't asked about a form that is done.
    for (const [form, { isInPanel }] of forms.current) if (isInPanel) forms.current.delete(form);
    show(now.current?.before ?? null);
  }, [show]);
  const open = useCallback(
    async (panel: ReactNode, { name, comesBack, keepsPage, staysOpen }: Opening = {}) => {
      if (name !== undefined && name === now.current?.name) return true;
      if (!(await mayLose(({ isInPanel }) => isInPanel || !keepsPage))) return false;
      const before = comesBack ? now.current : null;
      count.current += 1;
      const number = count.current;
      const mayEnd = () => {
        if (now.current?.number === number) return true;
        show(without(now.current, number));
        return false;
      };
      const inPanel = new WrongFields();
      fields.current.set(number, inPanel);
      const inside = (
        <Fragment key={number}>
          <PanelEnd value={mayEnd}>
            <InPanel value>
              <WrongFieldsOf value={inPanel}>{panel}</WrongFieldsOf>
            </InPanel>
          </PanelEnd>
        </Fragment>
      );
      show({ number, panel: inside, name, before, path: staysOpen ? null : router.history.location.pathname });
      return true;
    },
    [mayLose, router, show],
  );
  const giveUp = useCallback(
    (isInPanel: boolean) => {
      for (const [form, place] of forms.current) if (!isInPanel || place.isInPanel) forms.current.delete(form);
      if (isInPanel) close();
      else if (router.history.canGoBack()) router.history.back();
      else router.history.push("/");
    },
    [close, router],
  );
  useEffect(() => {
    const there = now.current;
    const stays = there && onPage(there, path);
    if (stays !== there) show(stays);
  }, [path, show]);
  const panel = shown?.panel ?? null;
  const value = useMemo(
    () => ({ panel, open, close, isUnsaved, mayLeave, note, giveUp }),
    [panel, open, close, isUnsaved, mayLeave, note, giveUp],
  );
  return (
    <Context value={value}>
      <WrongFieldsOf value={onPageFields}>{children}</WrongFieldsOf>
    </Context>
  );
}
