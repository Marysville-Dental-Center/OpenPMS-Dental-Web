// SPDX-License-Identifier: AGPL-3.0-or-later
// What the pages of HL7 read: the practice's definitions, those that the program has built in, and which kinds this server exchanges itself.
import { useQuery } from "@tanstack/react-query";
import { readBuiltInHl7 } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { useWhole } from "../whole";
import { servedBy } from "./rules";

export const old = { types: ["hl7def.*"] } as const;

export const useBuiltIn = () =>
  // stays: they are part of the web server, and the same as long as it runs.
  useQuery({ queryKey: ["built-in-hl7"], queryFn: readBuiltInHl7, staleTime: Number.POSITIVE_INFINITY });

/** What this server can do, and why nothing can be changed here. */
export function useHl7() {
  const { missing } = useRights();
  const { data, error, refetch } = useApi("getCapabilities", {});
  const served = data && servedBy(data.data.Parts);
  const isServed = Boolean(served && (served.ordinary || served.lab));
  const right = missing("Setup");
  const allowed: Blocked = isServed ? right : { why: "This server doesn't exchange HL7 messages itself yet." };
  return { served, isServed, allowed, isReadOnly: Boolean(allowed.needs || allowed.why), error, refetch };
}

export function useDefinitions() {
  const stored = useWhole("listHL7Defs", {}, old);
  const builtIn = useBuiltIn();
  return {
    stored: stored.rows,
    builtIn: builtIn.data,
    error: stored.error ?? builtIn.error,
    refetch: () => {
      stored.refetch();
      void builtIn.refetch();
    },
  };
}
