// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, useMemo } from "react";
import { useLists } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { Failed, Loading } from "../../ui/States";
import { type Lists, listsOf } from "./categories";

/** The categories and settings of Imaging, as they are now. */
export function WithLists({ children }: { children: (lists: Lists) => ReactNode }) {
  const { lists, error, refetch } = useLists("Defs", "Prefs", "UserOdPrefs");
  const own = useMemo(() => lists && listsOf(lists), [lists]);
  if (own) return children(own);
  if (!error) return <Loading />;
  const trouble = troubleOf(error);
  return (
    <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
      <p>{trouble.text}</p>
    </Failed>
  );
}
