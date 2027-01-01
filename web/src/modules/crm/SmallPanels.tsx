// SPDX-License-Identifier: AGPL-3.0-or-later
// Beside the history: what a note said before it was changed, and the pictures of a text.
import { useEffect, useState } from "react";
import { useApi } from "../../app/data";
import { Panel } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import styles from "./Contact.module.css";
import { Trouble } from "./parts";
import { type Around, momentText } from "./words";

export function VersionsPanel({ NoteNum, around, onClose }: { NoteNum: number; around: Around; onClose: () => void }) {
  const answer = useApi("listCommNoteRevisions", { Path: { NoteNum } }, { old: { types: ["comm.note.*"] } });
  const versions = answer.data?.data.Items;
  return (
    <Panel title="Earlier versions" onClose={onClose}>
      {answer.error && !versions ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !versions ? (
        <Loading>Loading the versions</Loading>
      ) : versions.length === 0 ? (
        <p>The note was never changed.</p>
      ) : (
        <ul className={styles.lines}>
          {versions.map(({ Body, DateTimeReplaced, ReplacedByUserNum }) => (
            <li key={DateTimeReplaced}>
              <div className={styles.what}>
                <span>{Body}</span>
                <span className={styles.quiet}>
                  {`Until ${momentText(DateTimeReplaced, around)}, when ${around.user(ReplacedByUserNum) || "somebody"} changed it`}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function PicturesPanel({
  TextNum,
  pictures,
  onClose,
}: {
  TextNum: number;
  pictures: readonly number[];
  onClose: () => void;
}) {
  return (
    <Panel title={pictures.length === 1 ? "Picture" : "Pictures"} onClose={onClose}>
      <div className={styles.pictures}>
        {pictures.map((MediaIndex, at) => (
          <Picture key={MediaIndex} TextNum={TextNum} MediaIndex={MediaIndex} name={`Picture ${at + 1}`} />
        ))}
      </div>
    </Panel>
  );
}

function Picture({ TextNum, MediaIndex, name }: { TextNum: number; MediaIndex: number; name: string }) {
  const answer = useApi("getCommTextMedia", { Path: { TextNum, MediaIndex } }, { old: { types: [] } });
  const data = answer.data?.data;
  const [address, setAddress] = useState<string>();
  useEffect(() => {
    if (!data) return;
    const made = URL.createObjectURL(data);
    setAddress(made);
    return () => URL.revokeObjectURL(made);
  }, [data]);
  if (answer.error && !data) return <Trouble error={answer.error} onRetry={() => void answer.refetch()} />;
  if (!address) return <Loading>{`Loading ${name.toLowerCase()}`}</Loading>;
  return <img src={address} alt={name} />;
}
