// SPDX-License-Identifier: AGPL-3.0-or-later
// Chooses one of the practice's eForms. Nothing of it is saved before Save on its page.
import { useRouter } from "@tanstack/react-router";
import { useLists } from "../../app/lists";
import { troubleOf } from "../../app/problems";
import { Button } from "../../ui/Button";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Nothing } from "../../ui/States";
import styles from "./Forms.module.css";
import { later } from "./later";

export function AddEForm({ PatNum, onClose }: { PatNum: number; onClose: () => void }) {
  const { history } = useRouter();
  const { lists, error, refetch } = useLists("EFormDefs");
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="Add eForm" onClose={onClose}>
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={refetch}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !lists ? (
        <Loading />
      ) : lists.EFormDefs.length === 0 ? (
        <Nothing>The practice has no eForms yet. They are made in the setup of eForms.</Nothing>
      ) : (
        <ul className={styles.names} aria-label="eForms">
          {lists.EFormDefs.map(({ EFormDefNum, Description }) => (
            <li key={EFormDefNum}>
              <Button
                why={later("form-fill")}
                onPress={() => {
                  history.push(`/forms/0?Is=eForm&PatNum=${PatNum}&EFormDefNum=${EFormDefNum}`);
                  onClose();
                }}
              >
                {Description}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
