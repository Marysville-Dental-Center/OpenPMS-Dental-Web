// SPDX-License-Identifier: AGPL-3.0-or-later
// What the card and the two panels get of the image that somebody has chosen.
import { useEffect } from "react";
import type { Capture } from "../../../api/captures";
import type { PatientRow } from "../../../app/patient";
import type { Pictures } from "./pictures";
import type { CaptureLists } from "./Shown";

export interface ChosenProps {
  capture: Capture;
  patient: PatientRow | undefined;
  /** The names of the patients are there, or can't be had. */
  isNamed: boolean;
  lists: CaptureLists | undefined;
  pictures: Pictures;
  /** It is decided: nothing is chosen any more, so that the next click never meets another image. */
  onOver: () => void;
  /** A panel shows it, so the page needn't show it a second time. */
  onPanel: (isOpen: boolean) => void;
}

/** For the two panels. */
export function useInPanel(onPanel: ChosenProps["onPanel"]): void {
  useEffect(() => {
    onPanel(true);
    return () => onPanel(false);
  }, [onPanel]);
}
