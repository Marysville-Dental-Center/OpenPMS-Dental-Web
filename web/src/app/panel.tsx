// SPDX-License-Identifier: AGPL-3.0-or-later
// The one panel at the right side, and what isn't saved yet.

import { useLocation, useRouter } from "@tanstack/react-router";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CoveredBy } from "../ui/covered";
import { type Question, useAsk } from "../ui/Dialog";
import { PanelEnd, PanelLeave, PanelTells } from "../ui/Panel";
import { WrongFields, WrongFieldsOf } from "../ui/wrong";

export interface Opening {
  /** What it shows: "procedure 4471". Opening the same again leaves it as it is, with what was typed. */
  name?: string;
  /**
   * It opens over the panel that is there, as a procedure does from an appointment. That one stays below, out of sight, with what was typed in
   * it, and shows again when this one closes. So nobody is asked about it. Is the one that opens there already, further below, one goes back to it.
   */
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
   * Opens a panel in place of the one that is there and those below it. Asks first when something in them isn't saved. It belongs to the page:
   * on another one it closes. Who wants both goes to the page first and opens the panel then.
   *
   * From a panel a function opens another one, and hands it what closes that one: `open((close) => <StockPanel onClose={close} />)`. The `close`
   * that one has there oneself closes one's own.
   */
  open: (panel: ReactNode | ((close: () => void) => ReactNode), opening?: Opening) => Promise<boolean>;
  /** In a panel: closes that one, also when another one was opened over it meanwhile. On the page: closes the one that shows. */
  close: () => void;
  /** Closes that one, wherever it stands. */
  closePanel: (panel: number) => void;
  /** Whether something anywhere on the page isn't saved. */
  isUnsaved: () => boolean;
  /** The same, with what stays from page to page (`isKept`): closing the tab loses it too. */
  isAnythingTyped: () => boolean;
  /** Asks, if something isn't saved, before the whole page ends: logging off, loading it anew. Then what stays from page to page is lost too. */
  mayEnd: () => Promise<boolean>;
  /**
   * Asks, if something isn't saved, whether to leave it. Going `to` an address leaves all there is, but for a form's own pages. Without an
   * address, and in a panel, only what is in this panel is left.
   */
  mayLeave: (to?: string) => Promise<boolean>;
  note: (form: object, isUnsaved: boolean, at?: Place) => void;
  /** Goes on by `go`: at once where nothing is lost, else after the question. In a panel it is about that one alone, and `close` in `go` closes it. */
  leave: (go: () => void) => void;
  leavePanel: (panel: number, go: () => void) => void;
  /** `mayLeave` without an address, for that panel. Null: everything there is. */
  mayLeavePanel: (panel: number | null) => Promise<boolean>;
  /** Leaves what isn't saved, without a question: closes that panel, or goes back from the page (null). Who calls it has asked. */
  giveUp: (panel: number | null) => void;
}
interface Place {
  within?: string | undefined;
  /** The panel in which the form is. Without one it is on the page. */
  panel?: number | null;
  /** It was sent, and no answer came (doubt.tsx). */
  isInDoubt?: boolean;
  /** What is lost, where that is more than what was typed: "3 photos aren't in the chart yet." */
  text?: string | undefined;
  /** Closing the panel puts it right by itself: only another way out is asked about. */
  isPutRight?: boolean | undefined;
  /** In place of the usual question: for what runs or is half done, which nobody has typed. */
  question?: (() => Question | undefined) | undefined;
  /** The panel itself says it, by its `isUnsaved`. A form in it that says it too knows more about it, so then only that one counts. */
  isOfPanel?: boolean;
  /** It stays from page to page, and from patient to patient, as long as one is signed in. */
  isKept?: boolean;
}

const Context = createContext<SidePanel | null>(null);
const InPanel = createContext<number | null>(null);
/** The panel in which this stands. Null: on the page. */
export const useOwnPanel = (): number | null => use(InPanel);

export function useSidePanel(): SidePanel {
  const panel = use(Context);
  if (!panel) throw new Error("useSidePanel needs a SidePanelProvider around it");
  const own = use(InPanel);
  return useMemo(
    () =>
      own === null
        ? panel
        : {
            ...panel,
            close: () => panel.closePanel(own),
            leave: (go) => panel.leavePanel(own, go),
            mayLeave: (to) => (to === undefined ? panel.mayLeavePanel(own) : panel.mayLeave(to)),
          },
    [panel, own],
  );
}

/** Whether the page may be loaded anew. Also where there is no frame any more, because the frame itself failed. */
export function useMayLeave(): () => Promise<boolean> {
  return use(Context)?.mayEnd ?? (() => Promise.resolve(true));
}

/**
 * A form says whether it has something that isn't saved. Nobody leaves it then without being asked. One form on several pages says under
 * which address they are (`within: "/setup/preferences"`): from one to the other nobody is asked. `text` says what is lost. `isKept`: it stays
 * wherever one goes, and only closing the tab, loading the page anew and logging off lose it. `question` takes the place of the usual one for
 * what only runs. `isPutRight`: the panel's own closing sees to it, so that its X asks nothing about it.
 */
export function useUnsaved(
  isUnsaved: boolean,
  {
    within,
    text,
    question,
    isPutRight,
    isKept = false,
  }: {
    within?: string;
    text?: string | undefined;
    question?: Question | undefined;
    isPutRight?: boolean;
    isKept?: boolean;
  } = {},
): void {
  const { note } = useSidePanel();
  const panel = use(InPanel);
  const form = useRef({});
  const asked = useRef(question);
  useLayoutEffect(() => {
    asked.current = question;
  });
  useLayoutEffect(() => {
    const own = form.current;
    note(own, isUnsaved, { within, panel, text, isKept, isPutRight, question: () => asked.current });
    return () => note(own, false);
  }, [isUnsaved, note, within, panel, text, isKept, isPutRight]);
}

/** Without that one, wherever it stands. One that is gone already changes nothing. */
const without = (shown: Shown | null, number: number): Shown | null =>
  shown === null || shown.number === number
    ? (shown?.before ?? null)
    : { ...shown, before: without(shown.before, number) };

/** All of them, the one that shows last. */
const stackOf = (shown: Shown | null): readonly Shown[] => (shown ? [...stackOf(shown.before), shown] : []);

/** Those that may be there on this page. */
const onPage = (shown: Shown | null, path: string): Shown | null => {
  if (shown === null) return null;
  const before = onPage(shown.before, path);
  if (shown.path !== null && shown.path !== path) return before;
  return before === shown.before ? shown : { ...shown, before };
};

const isWithin = (to: string, within: string | undefined): boolean =>
  within !== undefined && (to === within || to.startsWith(`${within}/`));

const unsaved = {
  title: "Leave without saving?",
  text: "What you changed isn't saved yet.",
  yes: "Leave without saving",
  no: "Stay",
};
/** Each once. */
const joined = (texts: readonly ReactNode[]): ReactNode => {
  const all = [...new Set(texts)];
  return all.every((one) => typeof one === "string") ? all.join(" ") : all[0];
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

  const isUnsaved = useCallback(() => [...forms.current.values()].some(({ isKept }) => !isKept), []);
  const isAnythingTyped = useCallback(() => forms.current.size > 0, []);
  /** True at once where nothing is lost; a promise only where it asks. */
  const askLost = useCallback(
    (isLost: (place: Place) => boolean, isEnd = false): true | Promise<boolean> => {
      const all = [...forms.current.values()].filter(({ isKept }) => isEnd || !isKept);
      const counts = ({ isOfPanel, panel }: Place) =>
        !isOfPanel || !all.some((one) => !one.isOfPanel && !one.isKept && one.panel === panel);
      const lost = all.filter((one) => counts(one) && isLost(one));
      if (lost.length === 0) return true;
      if (lost.some(({ isInDoubt }) => isInDoubt)) return ask(inDoubt);
      const own = lost.map(({ question }) => question?.());
      const [first] = own;
      if (first && own.every(Boolean)) return ask({ ...first, text: joined(own.map((one) => one?.text)) });
      return ask({ ...unsaved, text: joined(lost.map(({ text }, at) => own[at]?.text ?? text ?? unsaved.text)) });
    },
    [ask],
  );
  const mayLose = useCallback(
    async (isLost: (place: Place) => boolean, isEnd = false) => askLost(isLost, isEnd),
    [askLost],
  );
  /** The one that is being left: a page's `close` means it then, also where another has opened over it while the question stood there. */
  const leaving = useRef<number | null>(null);
  const leavePanel = useCallback(
    (panel: number, go: () => void) => {
      const end = () => {
        leaving.current = panel;
        try {
          go();
        } finally {
          leaving.current = null;
        }
      };
      const may = askLost((place) => place.panel === panel && !place.isPutRight);
      if (may === true) end();
      else void may.then((isSure) => isSure && end());
    },
    [askLost],
  );
  const leave = useCallback(
    (go: () => void) => {
      const may = askLost(() => true);
      if (may === true) go();
      else void may.then((isSure) => isSure && go());
    },
    [askLost],
  );
  const mayLeave = useCallback(
    (to?: string) => mayLose(({ within }) => to === undefined || !isWithin(to, within)),
    [mayLose],
  );
  const mayEnd = useCallback(() => mayLose(() => true, true), [mayLose]);
  const mayLeavePanel = useCallback(
    (panel: number | null) => mayLose((place) => panel === null || place.panel === panel),
    [mayLose],
  );
  const note = useCallback((form: object, is: boolean, at: Place = {}) => {
    if (is) forms.current.set(form, at);
    else forms.current.delete(form);
  }, []);
  /** At once: who saves, closes and goes on to another page isn't asked about a form that is done. */
  const forget = useCallback((isDone: (place: Place) => boolean) => {
    for (const [form, place] of forms.current) if (isDone(place)) forms.current.delete(form);
  }, []);
  const closePanel = useCallback(
    (number: number) => {
      forget(({ panel }) => panel === number);
      show(without(now.current, number));
    },
    [forget, show],
  );
  const close = useCallback(() => {
    const number = leaving.current ?? now.current?.number;
    if (number !== undefined) closePanel(number);
  }, [closePanel]);
  const open = useCallback(
    async (
      given: ReactNode | ((close: () => void) => ReactNode),
      { name, comesBack, keepsPage, staysOpen }: Opening = {},
    ) => {
      if (name !== undefined && name === now.current?.name) return true;
      const below = comesBack && name !== undefined && stackOf(now.current).find((one) => one.name === name);
      if (below) {
        const over = stackOf(now.current).filter(({ number }) => number > below.number);
        const isOver = (place: Place) => over.some(({ number }) => number === place.panel);
        if (!(await mayLose(isOver))) return false;
        forget(isOver);
        show(below);
        return true;
      }
      if (!(await mayLose(({ panel: own = null }) => (own === null ? !keepsPage : !comesBack)))) return false;
      const before = comesBack ? now.current : null;
      count.current += 1;
      const number = count.current;
      const mayEnd = () => {
        if (now.current?.number === number) return true;
        closePanel(number);
        return false;
      };
      const tells = (form: object, is: boolean) => note(form, is, { panel: number, isOfPanel: true });
      const leaveIt = (_: boolean | undefined, go: () => void) => leavePanel(number, go);
      const inPanel = new WrongFields();
      fields.current.set(number, inPanel);
      const inside = (
        <PanelEnd value={mayEnd}>
          <InPanel value={number}>
            <WrongFieldsOf value={inPanel}>
              <PanelTells value={tells}>
                <PanelLeave value={leaveIt}>
                  {typeof given === "function" ? given(() => closePanel(number)) : given}
                </PanelLeave>
              </PanelTells>
            </WrongFieldsOf>
          </InPanel>
        </PanelEnd>
      );
      show({ number, panel: inside, name, before, path: staysOpen ? null : router.history.location.pathname });
      return true;
    },
    [mayLose, router, show, forget, closePanel, leavePanel, note],
  );
  const giveUp = useCallback(
    (panel: number | null) => {
      if (panel !== null) return closePanel(panel);
      forget(() => true);
      if (router.history.canGoBack()) router.history.back();
      else router.history.push("/");
    },
    [closePanel, forget, router],
  );
  useEffect(() => {
    const there = now.current;
    const stays = onPage(there, path);
    if (stays !== there) show(stays);
  }, [path, show]);
  // Those below stay in the page, each at its place, so that what is typed in them stays too.
  const panel = useMemo(
    () =>
      shown &&
      stackOf(shown).map((one) => (
        <CoveredBy key={one.number} value={one !== shown}>
          {one.panel}
        </CoveredBy>
      )),
    [shown],
  );
  const value = useMemo(
    () => ({
      panel,
      open,
      close,
      closePanel,
      isUnsaved,
      isAnythingTyped,
      mayLeave,
      mayEnd,
      mayLeavePanel,
      leave,
      leavePanel,
      note,
      giveUp,
    }),
    [
      panel,
      open,
      close,
      closePanel,
      isUnsaved,
      isAnythingTyped,
      mayLeave,
      mayEnd,
      mayLeavePanel,
      leave,
      leavePanel,
      note,
      giveUp,
    ],
  );
  // One that stands in the page itself.
  const tellsPage = useCallback(
    (form: object, is: boolean) => note(form, is, { panel: null, isOfPanel: true }),
    [note],
  );
  // The page's other forms stay when it closes: so they count only where the panel doesn't say itself how it is.
  const leavesPage = useCallback(
    (isUnsaved: boolean | undefined, go: () => void) => {
      const may =
        isUnsaved === undefined ? askLost(({ panel: own = null }) => own === null) : !isUnsaved || ask(unsaved);
      if (may === true) go();
      else void may.then((isSure) => isSure && go());
    },
    [askLost, ask],
  );
  return (
    <Context value={value}>
      <PanelTells value={tellsPage}>
        <PanelLeave value={leavesPage}>
          <WrongFieldsOf value={onPageFields}>{children}</WrongFieldsOf>
        </PanelLeave>
      </PanelTells>
    </Context>
  );
}
