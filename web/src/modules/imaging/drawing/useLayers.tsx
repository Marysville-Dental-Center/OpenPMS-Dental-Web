// SPDX-License-Identifier: AGPL-3.0-or-later
// Which drawings show now, on all images and mounts, for as long as the person is signed in. What goes out of the program goes as it shows.
import { useSyncExternalStore } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import type { Drawing } from "../changes/drawings";
import type { ShownLayers } from "../changes/layers";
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
export const useLayers = (): ShownLayers => useSyncExternalStore(subscribe, layersNow);

/** Whether something is there that a person drew, and doesn't show. */
export const isHiding = ({ hasDrawings }: ShownLayers, drawings: readonly Drawing[]): boolean =>
  !hasDrawings && drawings.some((one) => !one.Finding && one.DrawType !== "ScaleValue");

/** Below a picture from which something was taken away: nobody is to think that there is nothing. */
export const HiddenWords = () => (
  <Bar kind="info" isFlat actions={<Button onPress={() => setLayers({ hasDrawings: true })}>Show it</Button>}>
    What people drew is hidden here by Filter, and in Print, Export and Copy too.
  </Bar>
);
/** What has gone out without something says so. */
export const leftOutOf = ({ Drawings }: { Drawings: readonly Drawing[] }): string[] =>
  isHiding(layersNow(), Drawings) ? ["What people drew isn't in it, as Filter hides it."] : [];
