// SPDX-License-Identifier: AGPL-3.0-or-later
// Where the page leads to: the panel or the page of one record, and the patient's other pages.
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useOpenPanel } from "../../app/panels";
import { addressFor, recordAt } from "../../app/places";
import type { Found } from "./activity";

export const pageOf = (place: string, PatNum: number): string => addressFor(place, "", PatNum) ?? "/";

export function useOpens(): (found: Found) => void {
  const openPanel = useOpenPanel();
  const { history } = useRouter();
  return useCallback(
    ({ what, number }) => {
      if (what === "appointment") void openPanel("appointment", { AptNum: number });
      else if (what === "commlog") void openPanel("commlog", { CommlogNum: number });
      else if (what === "email") void openPanel("email-compose", { EmailMessageNum: number });
      else if (what === "payment") void openPanel("payment", { PayNum: number });
      else history.push(recordAt("claim", number) ?? "/");
    },
    [openPanel, history],
  );
}
