// SPDX-License-Identifier: AGPL-3.0-or-later
// The one panel at the right side, and what isn't saved yet.
import { createContext, type ReactNode, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAsk } from "../ui/Dialog";

interface SidePanel {
  /** What is open. */
  panel: ReactNode;
  /** Opens a panel in place of the one that is there. Asks first when something in that one isn't saved. */
  open: (panel: ReactNode) => Promise<boolean>;
  close: () => void;
  /** Whether something anywhere on the page isn't saved. */
  isUnsaved: () => boolean;
  /** Asks, if something isn't saved, whether to leave it. */
  mayLeave: () => Promise<boolean>;
  note: (form: object, isUnsaved: boolean) => void;
}

const Context = createContext<SidePanel | null>(null);

export function useSidePanel(): SidePanel {
  const panel = use(Context);
  if (!panel) throw new Error("useSidePanel needs a SidePanelProvider around it");
  return panel;
}

/** A form says whether it has something that isn't saved. Nobody leaves it then without being asked. */
export function useUnsaved(isUnsaved: boolean): void {
  const { note } = useSidePanel();
  const form = useRef({});
  useEffect(() => {
    const own = form.current;
    note(own, isUnsaved);
    return () => note(own, false);
  }, [isUnsaved, note]);
}

export function SidePanelProvider({ children }: { children: ReactNode }) {
  const ask = useAsk();
  const [panel, setPanel] = useState<ReactNode>(null);
  const forms = useRef(new Set<object>());

  const isUnsaved = useCallback(() => forms.current.size > 0, []);
  const mayLeave = useCallback(
    async () =>
      forms.current.size === 0 ||
      (await ask({
        title: "Leave without saving?",
        text: "What you changed isn't saved yet.",
        yes: "Leave without saving",
        no: "Stay",
      })),
    [ask],
  );
  const note = useCallback((form: object, is: boolean) => {
    if (is) forms.current.add(form);
    else forms.current.delete(form);
  }, []);
  const close = useCallback(() => setPanel(null), []);
  const open = useCallback(
    async (next: ReactNode) => {
      if (!(await mayLeave())) return false;
      setPanel(next);
      return true;
    },
    [mayLeave],
  );
  const value = useMemo(
    () => ({ panel, open, close, isUnsaved, mayLeave, note }),
    [panel, open, close, isUnsaved, mayLeave, note],
  );
  return <Context value={value}>{children}</Context>;
}
