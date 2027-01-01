// SPDX-License-Identifier: AGPL-3.0-or-later
// A record that a panel reads for itself. It is read each time the panel opens, and stays as it was read while it is open: what colleagues
// save meanwhile doesn't change what one is editing, and the save says that it is old.
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useId } from "react";
import { type Answer, ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { troubleOf } from "../../app/problems";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";

type Name = keyof Operations;

export function Opened<N extends Name>({
  name,
  inputs,
  title,
  about,
  onClose,
  children,
}: {
  name: N;
  inputs: Omit<Operations[N], "Answer">;
  /** Until it is there. */
  title: string;
  about?: string;
  onClose: () => void;
  children: (data: Operations[N]["Answer"], etag: string | null) => ReactNode;
}) {
  // Its own: one that opens in the place of another reads for itself too.
  const id = useId();
  const { data, error, refetch } = useQuery({
    queryKey: ["opened", id, name, inputs],
    queryFn: () =>
      (ask as (name: N, inputs: Omit<Operations[N], "Answer">) => Promise<Answer<Operations[N]["Answer"]>>)(
        name,
        inputs,
      ),
    gcTime: 0,
  });
  if (data) return children(data.data, data.etag);
  return (
    <Panel title={title} about={about} onClose={onClose}>
      {error ? (
        <Failed title={troubleOf(error).title} onRetry={() => void refetch()}>
          <p>{troubleOf(error).text}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}
