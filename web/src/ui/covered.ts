// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel over which another one has opened. It keeps what was typed in it, and nobody sees, reaches or hears it until the other one closes:
// `Panel` hides itself by this, and `useKeys` takes its keys away.
import { createContext, use } from "react";

const Covered = createContext(false);
export const CoveredBy = Covered.Provider;
export const useIsCovered = (): boolean => use(Covered);
