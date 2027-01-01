// SPDX-License-Identifier: AGPL-3.0-or-later
// Which of the patient's images belong to a lab order, or that it waits for them.
import { useState } from "react";
import { useInPractice } from "../../app/clock";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import { defsOf, useLists } from "../../app/lists";
import { useUnsaved } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { shortDate } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Failed, Loading, Locked, Nothing } from "../../ui/States";
import styles from "./Labs.module.css";
import { useImages } from "./OrderCard";
import { wordsFor } from "./words";

const Extensions = ["jpg", "jpeg", "png", "bmp", "gif", "tif", "tiff", "dcm"];

export function ImagesPanel({
  PatNum,
  EhrLabNum,
  onClose,
}: {
  PatNum: number;
  EhrLabNum: number;
  onClose: () => void;
}) {
  const inPractice = useInPractice();
  const rights = useRights();
  const isOn = rights.isKnown && rights.may("ImagingModule");
  const { answer, DocNums, isWaiting } = useImages(EhrLabNum);
  const { lists } = useLists("Defs");
  const images = useApi(
    "listDocuments",
    { Query: { PatNum, Extensions, Limit: 1000 } },
    { isOn, old: { types: ["document.*"], PatNum } },
  );
  const { save, isSaving } = useSave("setEhrLabImages");
  const [mine, setMine] = useState<{ DocNums: readonly number[]; isWaiting: boolean } | null>(null);
  const [trouble, setTrouble] = useState("");
  const now = mine ?? { DocNums: DocNums ?? [], isWaiting };
  useUnsaved(mine !== null);
  const rows = images.data?.data.Items;
  const toggle = (DocNum: number) =>
    setMine({
      ...now,
      DocNums: now.DocNums.includes(DocNum) ? now.DocNums.filter((one) => one !== DocNum) : [...now.DocNums, DocNum],
    });
  const error = answer.error ?? images.error;
  const problem = error ? troubleOf(error) : null;
  const isReady = rows && DocNums && lists;
  return (
    <Panel
      title="Lab Images"
      isUnsaved={mine !== null}
      isSaving={isSaving}
      message={trouble && <Bar kind="danger">{trouble}</Bar>}
      {...(isReady && {
        onSave: async () => {
          if (now.isWaiting && now.DocNums.length > 0) {
            setTrouble(
              "'Waiting for Images' is only allowed if there are no images currently attached. Detach all images or uncheck 'Waiting for Images'.",
            );
            return false;
          }
          const Body = { IsWaiting: now.isWaiting, DocNums: [...now.DocNums] };
          const saved = await save({ Path: { EhrLabNum }, Body });
          if (!saved.ok) setTrouble(wordsFor(saved.error));
          else {
            void answer.refetch({ cancelRefetch: false });
            onClose();
          }
          return false;
        },
      })}
      onClose={onClose}
    >
      {rights.isKnown && !isOn ? (
        <Locked {...rights.missing("ImagingModule")} />
      ) : isReady ? (
        <div className={styles.stack}>
          <CheckField
            label="Waiting for Images"
            checked={now.isWaiting}
            onChange={(next) => setMine({ ...now, isWaiting: next })}
          />
          {rows.length === 0 && <Nothing>This patient has no images.</Nothing>}
          <ul className={styles.images} aria-label="Images of the patient">
            {rows.map(({ DocNum = 0, DateCreated, DocCategory, Description }) => {
              const category = defsOf(lists.Defs, "ImageCats").find((one) => one.DefNum === DocCategory)?.ItemName;
              const day = DateCreated && shortDate(inPractice(DateCreated).day);
              return (
                <li key={DocNum}>
                  <CheckField
                    label={[day, category, Description].filter(Boolean).join(" · ") || `Image ${DocNum}`}
                    checked={now.DocNums.includes(DocNum)}
                    onChange={() => toggle(DocNum)}
                  />
                  <Link to={`/images/${DocNum}`} target="_blank" rel="noopener">
                    Look
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : problem ? (
        <Failed
          title={problem.title}
          request={problem.request}
          onRetry={() => {
            void answer.refetch();
            void images.refetch();
          }}
        />
      ) : (
        <Loading>Reading the images</Loading>
      )}
    </Panel>
  );
}
