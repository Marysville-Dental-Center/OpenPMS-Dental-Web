// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ListRows } from "../../app/lists";
import { fromArgb } from "../../ui/colors";
import type { Choice } from "../../ui/PickField";

/** For a field in which one chooses a provider: what staff call them, their color, and hidden ones behind "Show all". */
export const providerChoices = (providers: readonly ListRows["Providers"][]): Choice<number>[] =>
  providers.map((one) => ({
    value: one.ProvNum,
    text: [one.LName, one.FName].filter(Boolean).join(", "),
    short: one.Abbr,
    color: fromArgb(one.ProvColor) ?? undefined,
    isHidden: one.IsHidden,
  }));
