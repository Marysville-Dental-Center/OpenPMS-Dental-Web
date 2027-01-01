// SPDX-License-Identifier: AGPL-3.0-or-later
// The helper beside this browser, and what was begun with it.
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "../../../api/client";
import { type Beside, readBeside } from "../../../api/helper";

const KEY = ["helper beside this browser"];
/** While something has to happen elsewhere first: a helper is paired, a series of another patient ends. */
const LOOK = 5_000;

export function useBeside(patNum: number, isOn: boolean) {
  const { data, error, refetch } = useQuery({
    queryKey: KEY,
    queryFn: ({ client, signal }) => readBeside({ signal, background: client.getQueryData<Beside>(KEY) !== undefined }),
    enabled: isOn,
    staleTime: 0,
    gcTime: 0,
    refetchInterval: ({ state }) =>
      state.data && (!state.data.Helper || isOfAnother(state.data, patNum)) ? LOOK : false,
  });
  /** This web server was built without the helper. */
  const isNone = error instanceof ApiError && error.status === 404;
  return { beside: data, isNone, error: isNone ? null : error, refetch };
}

/** One of another patient that isn't over. */
export const isOfAnother = ({ Series, Of }: Beside, patNum: number): boolean =>
  Series !== null && Of !== undefined && Of !== null && !Of.IsOver && Of.PatNum !== patNum;
