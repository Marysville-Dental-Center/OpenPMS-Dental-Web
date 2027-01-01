// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel with a list, and below it the form of the row that is chosen. Panel and list stay where they are while one goes from row to row.
import { type ReactNode, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Bar } from "../../ui/Bar";
import { type Blocked, Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Cancel } from "./insurance/FamilyPanel";
import styles from "./ListPanel.module.css";

/** What the panel's buttons do with the form. */
interface Handle {
  store: () => Promise<boolean>;
  remove: () => Promise<void>;
}
interface State {
  isSaving: boolean;
  isUnsaved: boolean;
  fault: string | null;
}
const atRest: State = { isSaving: false, isUnsaved: false, fault: null };

/** What the panel gives its form. */
export interface Ties {
  handle: Ref<Handle>;
  /** `null`: there is no form any more. */
  onState: (state: State | null) => void;
}

/** For the form: its save, its delete, and how it is. */
export function useForm({ handle, onState }: Ties, does: Handle, { isSaving, isUnsaved, fault }: State): void {
  useImperativeHandle(handle, () => does);
  useEffect(() => onState({ isSaving, isUnsaved, fault }), [onState, isSaving, isUnsaved, fault]);
  useEffect(() => () => onState(null), [onState]);
}

export function ListPanel({
  title,
  about,
  onClose,
  fault,
  canSave = true,
  remove,
  buttons,
  form,
  children,
}: {
  title: string;
  /** Whose they are. */
  about: string;
  onClose: () => void;
  /** Of what stands above the form. */
  fault: string | null;
  canSave?: boolean;
  /** For a row that is stored: the word on the button, and what is missing for it. */
  remove?: Blocked & { name: string };
  buttons?: ReactNode;
  form: (ties: Ties) => ReactNode;
  /** The list and its buttons. */
  children: ReactNode;
}) {
  const handle = useRef<Handle>(null);
  const [state, setState] = useState<State | null>(null);
  const { isSaving, isUnsaved, fault: own } = state ?? atRest;
  const said = own ?? fault;
  return (
    <Panel
      title={title}
      about={about}
      isWide
      onClose={onClose}
      {...(state && canSave && { onSave: async () => (await handle.current?.store()) ?? false })}
      isSaving={isSaving}
      isUnsaved={isUnsaved}
      message={said && <Bar kind="danger">{said}</Bar>}
      buttons={
        <>
          <Cancel onClose={onClose} />
          {buttons}
          {state && remove && (
            <span className={styles.right}>
              <Button
                kind="danger"
                icon="delete"
                busy={isSaving}
                needs={remove.needs}
                why={remove.why}
                onPress={() => void handle.current?.remove()}
              >
                {remove.name}
              </Button>
            </span>
          )}
        </>
      }
    >
      {children}
      {form({ handle, onState: setState })}
    </Panel>
  );
}
