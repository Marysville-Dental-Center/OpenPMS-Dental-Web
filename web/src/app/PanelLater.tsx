// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel of app/ whose code comes only when somebody opens it, or a moment after the first page: nobody waits for it before that page stands.
import { CatchBoundary } from "@tanstack/react-router";
import { type ComponentType, Suspense } from "react";
import { Panel } from "../ui/Panel";
import { Loading } from "../ui/States";
import { Parts } from "./built";
import { useSidePanel } from "./panel";
import { Wrong } from "./Wrong";

/** `const code = panelCode(() => import("./SelectPatientPanel"))`, once in its file; the panel is the default export there. */
export const panelCode = <Props,>(load: () => Promise<{ default: ComponentType<Props> }>): Parts<Props> =>
  new Parts<Props>({ "panel.tsx": load });

/** `<PanelLater title="Select Patient" code={code} inputs={{ onSelect }} />` */
export function PanelLater<Props extends object>({
  title,
  code,
  inputs,
}: {
  title: string;
  code: Parts<Props>;
  inputs: Props;
}) {
  const { close } = useSidePanel();
  const Part = code.get("panel") as ComponentType<Props>;
  return (
    <CatchBoundary getResetKey={() => title} errorComponent={Wrong}>
      <Suspense
        fallback={
          <Panel title={title} onClose={close}>
            <Loading />
          </Panel>
        }
      >
        <Part {...inputs} />
      </Suspense>
    </CatchBoundary>
  );
}
