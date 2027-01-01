// SPDX-License-Identifier: AGPL-3.0-or-later
import { isBuilt } from "../../app/places";

export const notYet = "Not here yet: use the Windows app.";
/** Hand to patient, for a sheet. With `undefined` it opens: all of it is built, and waits for the web server's part (docs/pages/form-fill.md). */
export const whyNotHanded: string | undefined = notYet;
/** Why a button that leads to a place can't be used: the place isn't built yet. */
export const later = (place: string): string | undefined => (isBuilt(place) ? undefined : notYet);
