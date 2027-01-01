// SPDX-License-Identifier: AGPL-3.0-or-later
import { isBuilt } from "../../app/places";

export const notYet = "Not here yet: use the Windows app.";
/** Why a button that leads to a place can't be used: the place isn't built yet. */
export const later = (place: string): string | undefined => (isBuilt(place) ? undefined : notYet);
