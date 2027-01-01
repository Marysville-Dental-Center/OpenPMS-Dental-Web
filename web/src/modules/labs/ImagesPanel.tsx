// SPDX-License-Identifier: AGPL-3.0-or-later
// Which of the patient's images belong to a lab order, or that it waits for them.
import { useRef, useState } from "react";
import { ApiError } from "../../api/client";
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
import { imagesIn, useImages } from "./OrderCard";
import { wordsFor } from "./words";

const Extensions = ["jpg", "jpeg", "png", "bmp", "gif", "tif", "tiff", "dcm"];

/** Refused for these alone, and so nothing is stored. */
function knowsNoOld(error: unknown): boolean {
  const errors = error instanceof ApiError && error.status === 400 ? (error.problem.errors ?? []) : [];
  return errors.length > 0 && errors.every(({ field, code }) => /Old$/.test(field) && code === "not_allowed");
}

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
  /** The server doesn't know the members `…Old`, as 1.0.0. */
  const isOlder = useRef(false);
  /** Only what somebody did here, as the list is saved whole and without a version: a colleague's image stays in it. */
  const [mine, setMine] = useState<{ changed: ReadonlyMap<number, boolean>; isWaiting?: boolean } | null>(null);
  const [trouble, setTrouble] = useState("");
  const withMine = (stored: readonly number[], waiting: boolean) => ({
    DocNums: [
      ...stored.filter((one) => mine?.changed.get(one) !== false),
      ...[...(mine?.changed ?? [])].filter(([one, isOn]) => isOn && !stored.includes(one)).map(([one]) => one),
    ],
    isWaiting: mine?.isWaiting ?? waiting,
  });
  const now = withMine(DocNums ?? [], isWaiting);
  useUnsaved(mine !== null);
  const rows = images.data?.data.Items;
  const toggle = (DocNum: number) =>
    setMine({ ...mine, changed: new Map(mine?.changed).set(DocNum, !now.DocNums.includes(DocNum)) });
  /** Only mine is changed in what is there, so when somebody else was faster it goes again by itself, over what is there then. */
  const saveMine = async (again = 2): Promise<false> => {
    const read = await answer.refetch();
    if (!read.data) {
      setTrouble(wordsFor(read.error));
      return false;
    }
    const [stored, waited] = imagesIn(read.data.data.Items);
    const next = withMine(stored, waited);
    if (next.isWaiting && next.DocNums.length > 0) {
      setTrouble(
        "'Waiting for Images' is only allowed if there are no images currently attached. Detach all images or uncheck 'Waiting for Images'.",
      );
      return false;
    }
    const Body = { IsWaiting: next.isWaiting, DocNums: next.DocNums };
    // What was read a moment ago, for the server after 1.0.0 to compare. These members go into the types when the specification has them.
    const old = isOlder.current ? {} : { DocNumsOld: stored, IsWaitingOld: waited };
    const saved = await save({ Path: { EhrLabNum }, Body: { ...Body, ...old } });
    if (saved.ok) {
      void answer.refetch({ cancelRefetch: false });
      onClose();
      return false;
    }
    const isUnknown = !isOlder.current && knowsNoOld(saved.error);
    if (isUnknown) isOlder.current = true;
    const isFaster = saved.error instanceof ApiError && saved.error.code === "changed_elsewhere";
    if (isUnknown || (isFaster && again > 0)) return saveMine(again - 1);
    setTrouble(wordsFor(saved.error));
    return false;
  };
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
        onSave: () => saveMine(),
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
            onChange={(next) => setMine({ changed: new Map(mine?.changed), isWaiting: next })}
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
