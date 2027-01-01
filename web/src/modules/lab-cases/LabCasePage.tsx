// SPDX-License-Identifier: AGPL-3.0-or-later
// One lab case on a page of its own (docs/pages/lab-cases.md): its steps, its order, and the visit it is for.
import { useRouter } from "@tanstack/react-router";
import { useRef } from "react";
import { AutoNotePanel } from "../../app/AutoNote";
import { insertAt } from "../../app/autoNotes";
import type { PageProps } from "../../app/built";
import { Link } from "../../app/Link";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { troubleOf } from "../../app/problems";
import { useWhose } from "../../app/whose";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { useKeys } from "../../ui/keys";
import { MenuButton } from "../../ui/Menu";
import { Empty, Failed, Loading } from "../../ui/States";
import { aboutCase, CaseBody } from "./CaseBody";
import { patientName, type Window } from "./cases";
import { useDictatedOrder } from "./DictatedOrder";
import styles from "./LabCase.module.css";
import { useActs } from "./useActs";
import { useCase, useStored } from "./useCase";

export function LabCasePage({ number }: PageProps) {
  if (number) return <One key={number} LabCaseNum={number} />;
  return (
    <>
      <h1 className="only-read">Lab Case</h1>
      <Empty title="No lab case is chosen" />
    </>
  );
}

function One({ LabCaseNum }: { LabCaseNum: number }) {
  const stored = useStored(LabCaseNum);
  const { window, isReady, error, retry } = stored;
  useWhose(window?.Patient?.PatNum, null);
  const status = (error as { status?: number } | null)?.status;
  // What one may not see any more isn't shown, and neither is what is gone.
  const isFinal = status === 403 || status === 404;
  if (error && (isFinal || !isReady)) {
    const { title, text, request } = troubleOf(error);
    return (
      <div className={styles.page}>
        <PageHead title="Lab Case" />
        <Failed title={status === 404 ? "Lab case no longer exists." : title} request={request} onRetry={retry}>
          {status !== 404 && <p>{text}</p>}
          <Link to="/lab-cases">All lab cases</Link>
        </Failed>
      </div>
    );
  }
  if (!isReady || !window)
    return (
      <>
        <h1 className="only-read">Lab Case</h1>
        <Loading>Reading the lab case</Loading>
      </>
    );
  return <Edit {...stored} window={window} />;
}

const nothing = {};

function Edit({
  window,
  laboratories,
  providers,
  readAgain,
  error,
  retry,
}: ReturnType<typeof useStored> & { window: Window }) {
  const router = useRouter();
  const tell = useTell();
  const openPanel = useOpenPanel();
  const { open, close } = useSidePanel();
  const { Patient } = window;
  const one = useCase({ window, PatNum: Patient?.PatNum ?? null, laboratories, providers, first: nothing, readAgain });
  const { form, why } = one;
  const { slip, more } = useActs(one, () => router.history.push("/lab-cases"));
  const dictated = useDictatedOrder(one, {
    PatNum: Patient?.PatNum ?? null,
    patient: Patient ? patientName(Patient) : "",
    isInPanel: false,
  });
  const save = async () => {
    if (!(await form.save())) return;
    dictated.saved();
    tell({ kind: "done", text: "The lab case is saved." });
  };
  useKeys(why ? [] : [{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);
  // What is typed after the panel has opened is there when its words come.
  const typed = useRef(form);
  typed.current = form;
  const compose = (at: number) =>
    void open(
      <AutoNotePanel
        onInsert={(words) => {
          const { mine, set } = typed.current;
          set({ Instructions: insertAt(mine.Instructions, words, at) });
        }}
        onClose={close}
      />,
      { name: "auto note" },
    );
  const about = aboutCase(one);
  return (
    <div className={styles.page}>
      <PageHead
        title="Lab Case"
        about={
          <>
            {about}
            {Patient && about && " · "}
            {Patient && (
              <Link to={`/patients/${Patient.PatNum}`}>{[Patient.FName, Patient.LName].filter(Boolean).join(" ")}</Link>
            )}
          </>
        }
        actions={
          <>
            <MenuButton icon="more" iconOnly iconAfter={undefined} entries={[slip, ...more]}>
              More for this lab case
            </MenuButton>
            {!why && (
              <Button kind="primary" busy={form.isSaving} onPress={() => void save()}>
                {form.isSaving ? "Saving" : "Save"}
              </Button>
            )}
          </>
        }
      />
      {why && <Bar kind="info">{why}</Bar>}
      {error ? (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${troubleOf(error).title}. What you see may have changed since.`}
        </Bar>
      ) : null}
      {form.trouble && <Bar kind="danger">{form.trouble}</Bar>}
      <CaseBody
        one={one}
        isPanel={false}
        onAutoNote={compose}
        dictate={dictated.button}
        onOpenVisit={(AptNum) => void openPanel("appointment", { AptNum })}
      />
    </div>
  );
}
