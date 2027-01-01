// SPDX-License-Identifier: AGPL-3.0-or-later
// A read that the audit trail is to have as an opening: the first one says so, and all later ones don't.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Answer, ask } from "../../api/client";
import type { Operations } from "../../api/types";

type Opens = {
  [N in keyof Operations]: Operations[N] extends { Query?: { Opened?: boolean } } ? N : never;
}[keyof Operations];

/**
 * `useApi(name, inputs, { isOn: opening.isDone })` beside it reads no second time: the answer of the opening is there already. `inputs` are
 * those with which the page opens.
 */
export function useOpened<N extends Opens>(
  name: N,
  inputs: Omit<Operations[N], "Answer">,
  isOn = true,
): { isDone: boolean; error: unknown; retry: () => void } {
  const memory = useQueryClient();
  const [state, setState] = useState<{ isDone: boolean; error: unknown }>({ isDone: false, error: null });
  const first = useRef(inputs);
  const isAsked = useRef(false);
  const read = useCallback(async () => {
    setState({ isDone: false, error: null });
    const given = first.current as { Query?: object };
    try {
      const answer = await (ask as (name: N, inputs: object) => Promise<Answer<unknown>>)(name, {
        ...given,
        Query: { ...given.Query, Opened: true },
      });
      memory.setQueryData([name, given], answer);
      setState({ isDone: true, error: null });
    } catch (error) {
      setState({ isDone: false, error });
    }
  }, [memory, name]);
  useEffect(() => {
    if (!isOn || isAsked.current) return;
    isAsked.current = true;
    void read();
  }, [isOn, read]);
  return { ...state, retry: () => void read() };
}
