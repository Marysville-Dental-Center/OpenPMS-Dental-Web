// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Screen } from "./answers";

export interface Gone {
  title: string;
  text: string;
  /** The words on the button that leads to Select Patient. */
  button: string;
}

/**
 * For a patient whom somebody has deleted meanwhile. Nothing of the patient shows any more, and nobody is selected: the page Patients says it,
 * since the patient's page is gone with them. No name is in it, as the words may outlive the page.
 */
export const goneOf = (screen: Pick<Screen, "Patient">): Gone | null =>
  screen.Patient.PatStatus === "Deleted"
    ? {
        title: "Selected patient has been deleted by another workstation.",
        text: "Nobody is selected now.",
        button: "Select Patient",
      }
    : null;
