// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel that does one thing, with the word for it on its button: Move, Add, Clone.
import type { ReactNode } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Panel } from "../../../ui/Panel";
import { Cancel, useLeave } from "../insurance/FamilyPanel";

export const ActPanel = ({
  title,
  word,
  isBusy,
  fault,
  onAct,
  onClose,
  children,
}: {
  title: string;
  word: string;
  isBusy: boolean;
  fault: string | null | undefined;
  onAct: () => void;
  onClose: () => void;
  children: ReactNode;
}) => (
  <Panel
    title={title}
    onClose={useLeave(onClose)}
    isSaving={isBusy}
    message={fault && <Bar kind="danger">{fault}</Bar>}
    buttons={
      <>
        <Button kind="primary" busy={isBusy} onPress={onAct}>
          {word}
        </Button>
        <Cancel onClose={onClose} />
      </>
    }
  >
    {children}
  </Panel>
);
