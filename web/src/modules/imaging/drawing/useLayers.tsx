// SPDX-License-Identifier: AGPL-3.0-or-later
// Which drawings show now, on all images and mounts, for as long as the person is signed in. What goes out of the program goes as it shows.
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useLists } from "../../../app/lists";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import type { Drawing } from "../changes/drawings";
import {
  type AnalysisLink,
  AT_FIRST,
  analysisLinkOf,
  hiddenFindings,
  kindsOf,
  ofLink,
  type ShownLayers,
} from "../changes/layers";
import { remember, remembered } from "../remembered";

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const layersNow = (): ShownLayers => remembered().layers;
export function setLayers(change: Partial<ShownLayers>): void {
  remember({ layers: { ...layersNow(), ...change } });
  for (const listener of listeners) listener();
}

/** Undefined: not read yet. Null: the practice has no such link. */
function useAnalysisLink(): AnalysisLink | null | undefined {
  const { lists } = useLists("Programs", "ProgramProperties");
  return useMemo(() => lists && analysisLinkOf(lists.Programs, lists.ProgramProperties), [lists]);
}
export function useLayers(): ShownLayers {
  const link = useAnalysisLink();
  useEffect(() => {
    if (link === undefined) return;
    const { off, fontSize } = layersNow();
    const now = ofLink(link);
    const isHidden = !remembered().hasLayers && link?.isShownAtFirst === false;
    remember({ hasLayers: true });
    if (isHidden || now.fontSize !== fontSize || now.off.join() !== off.join())
      setLayers({ ...now, ...(isHidden && { hasFindings: false }) });
  }, [link]);
  return useSyncExternalStore(subscribe, layersNow);
}
/** For a picture that somebody takes to another form, whatever is hidden here. */
export function useUsualLayers(): ShownLayers {
  const link = useAnalysisLink();
  return useMemo(() => ({ ...AT_FIRST, ...ofLink(link ?? null) }), [link]);
}

/** Whether something is there that a person drew, and doesn't show. */
export const isHiding = ({ hasDrawings }: ShownLayers, drawings: readonly Drawing[]): boolean =>
  !hasDrawings && drawings.some((one) => !one.Finding && one.DrawType !== "ScaleValue");

/** Below a picture from which something was taken away: nobody is to think that there is nothing. */
export const HiddenWords = () => (
  <Bar kind="info" isFlat actions={<Button onPress={() => setLayers({ hasDrawings: true })}>Show it</Button>}>
    What people drew is hidden here by Filter, and in Print, Export and Copy too.
  </Bar>
);
/** The same for what the image analysis has found. */
export function HiddenFindings({ drawings, layers }: { drawings: readonly Drawing[]; layers: ShownLayers }) {
  const hidden = hiddenFindings(drawings, layers);
  if (hidden.length === 0) return null;
  const showAll = () => setLayers({ hasFindings: true, hidden: AT_FIRST.hidden });
  return (
    <Bar kind="info" isFlat actions={<Button onPress={showAll}>Show them</Button>}>
      {`Hidden here by Layers, and in Print, Export and Copy too: ${kindsOf(hidden)}.`}
    </Bar>
  );
}
/** What has gone out without something says so. */
export function leftOutOf({ Drawings }: { Drawings: readonly Drawing[] }): string[] {
  const layers = layersNow();
  const found = kindsOf(hiddenFindings(Drawings, layers));
  return [
    ...(isHiding(layers, Drawings) ? ["What people drew isn't in it, as Filter hides it."] : []),
    ...(found ? [`Of the image analysis this isn't in it, as Layers hides it: ${found}.`] : []),
  ];
}
