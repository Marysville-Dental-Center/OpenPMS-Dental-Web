// SPDX-License-Identifier: AGPL-3.0-or-later
// Unassigned captures: the X-rays that were taken and are in no chart, from all computers whose helper is connected (docs/pages/unassigned-images.md).
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { type Capture, type Captures, readCaptures } from "../../../api/captures";
import { ApiError } from "../../../api/client";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { nameOf, type PatientRow, usePatients } from "../../../app/patient";
import { type Permission, useRights } from "../../../app/rights";
import { narrow, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { dayWords, shortDate, useToday } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Mark } from "../../../ui/Mark";
import { MenuButton } from "../../../ui/Menu";
import { Empty, Loading, Locked } from "../../../ui/States";
import styles from "../captures/Captures.module.css";
import { Chosen } from "../captures/Chosen";
import { type Decision, LIST, useDecisions } from "../captures/deciding";
import { type Pictures, usePicture, usePictures } from "../captures/pictures";
import { type CaptureLists, userOf, useTaken } from "../captures/Shown";
import { goneWords } from "../captures/useWay";
import { cameWords, daysBetween, isPart, LATE, takenFor, wayWords } from "../captures/words";

const title = "Unassigned Captures";
/** Any one of them: who can do none of the three has no use for the list. */
const any: readonly Permission[] = ["ImageCreate", "ImageEdit", "ImageDelete"];
/** No event tells of an image that waits, so the page looks again. */
const every = 15_000;

export default function UnassignedCaptures() {
  const { isKnown, missingAny } = useRights();
  if (!isKnown) return <Loading>Loading the images</Loading>;
  const blocked = missingAny(any);
  if (!blocked.needs && !blocked.why) return <Waiting />;
  return (
    <div className={styles.page}>
      <PageHead title={title} />
      <Locked {...blocked} />
    </div>
  );
}

function Waiting() {
  const { data, error, refetch } = useQuery({
    queryKey: LIST,
    queryFn: ({ client, signal }) =>
      readCaptures({ signal, background: client.getQueryData<Captures>(LIST) !== undefined }),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: every,
  });
  if (error instanceof ApiError && error.status === 404)
    return (
      <div className={styles.page}>
        <PageHead title={title} />
        <Empty title="No sensor computers are set up here">
          <p>
            X-rays are taken in the Windows app. What waits there stands in its own window Unassigned Captures, on each
            computer.
          </p>
        </Empty>
      </div>
    );
  if (!data)
    return error ? (
      <div className={styles.page}>
        <PageHead title={title} />
        <NotRead error={error} onRetry={() => void refetch()} />
      </div>
    ) : (
      <Loading>Loading the images</Loading>
    );
  return <All list={data} isOld={error !== null} onRetry={() => void refetch()} />;
}

/** "ROOM-3 isn't connected", "ROOM-3 and ROOM-4 aren't connected" */
const awayWords = (names: readonly string[]): string =>
  `${new Intl.ListFormat("en-US").format(names)} ${names.length === 1 ? "isn't" : "aren't"} connected`;

function All({ list, isOld, onRetry }: { list: Captures; isOld: boolean; onRetry: () => void }) {
  const today = useToday();
  const taken = useTaken();
  const pictures = usePictures();
  const { lists } = useLists("Defs", "Providers", "Userods");
  const { decisions, forget } = useDecisions();
  const isNarrow = useMedia(narrow);
  const [helper, setHelper] = useState<number | null>(null);
  // The oldest one at first. After that only what somebody chooses: no image moves below a hand that is about to click.
  const [chosen, setChosen] = useState<Capture | null>(list.Captures[0] ?? null);
  const [isInPanel, setInPanel] = useState(false);
  const isBusy = [...decisions.values()].some(({ is }) => is === "Running");

  const numbers = useMemo(() => {
    const all = [
      ...list.Captures.map(({ PatNum }) => PatNum),
      ...[...decisions.values()].flatMap(({ capture, place }) => [capture.PatNum, place?.PatNum ?? null]),
      chosen?.PatNum ?? null,
    ];
    return [...new Set(all.filter((one) => one !== null))].sort((one, other) => one - other);
  }, [list, decisions, chosen]);
  const named = usePatients(numbers);
  const patients = useMemo(() => new Map((named.rows ?? []).map((row) => [row.PatNum, row])), [named.rows]);
  const patientOf = ({ PatNum }: { PatNum: number | null }) => (PatNum === null ? undefined : patients.get(PatNum));

  const computers = useMemo(
    () => new Map(list.Captures.map(({ Helper, Computer }) => [Helper, Computer || `Helper ${Helper}`])),
    [list],
  );
  const own = helper !== null && computers.has(helper) ? helper : null;
  const rows = useMemo(() => list.Captures.filter(({ Helper }) => own === null || Helper === own), [list, own]);
  const now = chosen && list.Captures.find(({ Image }) => Image === chosen.Image);
  const isRunning = chosen !== null && decisions.get(chosen.Image)?.is === "Running";

  const columns = useMemo(
    () => columnsOf({ today, taken, pictures, patients, lists, isNarrow }),
    [today, taken, pictures, patients, lists, isNarrow],
  );
  const open = [...decisions.values()].filter(
    ({ is, capture }) =>
      is === "Elsewhere" || (is === "Lost" && !list.Captures.some(({ Image }) => Image === capture.Image)),
  );
  const count = list.Captures.length;
  return (
    <div className={styles.page}>
      <PageHead
        title={title}
        about={count === 1 ? "1 image waits" : `${count} images wait`}
        actions={
          computers.size > 1 && (
            <MenuButton
              entries={[
                { text: "All computers", isChecked: own === null, onSelect: () => setHelper(null) },
                ...[...computers].map(([number, text]) => ({
                  text,
                  isChecked: number === own,
                  onSelect: () => setHelper(number),
                })),
              ]}
            >
              {own === null ? "All computers" : (computers.get(own) ?? "")}
            </MenuButton>
          )
        }
      />
      {isOld && (
        <Bar kind="warning" actions={<Button onPress={onRetry}>Retry</Button>}>
          The list couldn't be read again just now, so it may be old.
        </Bar>
      )}
      {open.map((one) => (
        <Open key={one.capture.Image} decision={one} patients={patients} onClose={() => forget(one.capture.Image)} />
      ))}
      {list.Away.length > 0 && (
        <Bar kind="warning">
          <strong>{awayWords(list.Away.map((one) => one.Computer || `Helper ${one.Number}`))}:</strong> images that wait
          there don't show here. They are kept on that computer.
        </Bar>
      )}
      {count === 0 && !chosen ? (
        <Empty title="No image waits">
          <p>X-rays that couldn't be filed by themselves stand here, until somebody has decided about them.</p>
        </Empty>
      ) : (
        <div className={`${styles.both} ${isInPanel ? styles.alone : ""}`}>
          <div className={styles.list}>
            <Grid
              label={title}
              rows={rows}
              columns={columns}
              rowKey={rowKey}
              selected={new Set(chosen ? [chosen.Image] : [])}
              onSelect={(keys) => setChosen(rows.find(({ Image }) => keys.has(Image)) ?? null)}
              keepsOrder
              empty="No image waits."
            />
          </div>
          {isInPanel ? null : now || (chosen && isRunning) ? (
            <Chosen
              key={chosen?.Image}
              capture={now ?? chosen}
              patient={patientOf(now ?? chosen)}
              isNamed={named.rows !== undefined}
              lists={lists}
              pictures={pictures}
              onOver={() => setChosen(null)}
              onPanel={setInPanel}
            />
          ) : (
            <p className={`${styles.chosen} ${styles.nobody}`} role="status">
              {chosen ? goneWords : isBusy ? "It is being done." : "Choose an image to see it and to decide about it."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const rowKey = ({ Image }: Capture) => Image;

/** What isn't settled and stands in the list no more. */
function Open({
  decision: { is, capture, sent, place },
  patients,
  onClose,
}: {
  decision: Decision;
  patients: ReadonlyMap<number, PatientRow>;
  onClose: () => void;
}) {
  const { day, time } = useTaken()(capture);
  const which = `The image of ${shortDate(day)}, ${time}, from ${capture.Computer || `helper ${capture.Helper}`}`;
  const nameFor = (PatNum: number) => {
    const row = patients.get(PatNum);
    return row ? `${nameOf(row)} (#${PatNum})` : `patient #${PatNum}`;
  };
  if (is === "Elsewhere" && place)
    return (
      <Bar
        kind="warning"
        onClose={onClose}
        actions={<Link to={`/patients/${place.PatNum}/images?document=${place.DocNum}`}>Open it there</Link>}
      >
        {`${which} is in the chart of ${nameFor(place.PatNum)} already. If that is wrong, move it there.`}
      </Bar>
    );
  const PatNum = sent.way === "Reassign" ? sent.given.PatNum : capture.PatNum;
  const { name, done } = wayWords[sent.way];
  const where =
    sent.way === "Discard"
      ? "The audit trail says whether it was."
      : `Look whether it is in the chart of ${PatNum === null ? "the patient" : nameFor(PatNum)}.`;
  return (
    <Bar
      kind="warning"
      onClose={onClose}
      actions={
        sent.way !== "Discard" &&
        PatNum !== null && <Link to={`/patients/${PatNum}/images`}>Open the patient's images</Link>
      }
    >
      {`${which}: no sure answer came to "${name}". It waits no more, so it was most likely ${done}, or its computer went away. ${where}`}
    </Bar>
  );
}

function Small({ pictures, image }: { pictures: Pictures; image: string }) {
  const picture = usePicture(pictures, image);
  return (
    <span className={styles.small} ref={(element) => (element ? pictures.want(image) : undefined)}>
      {picture?.address && <img src={picture.address} alt="" draggable={false} />}
    </span>
  );
}

function columnsOf({
  today,
  taken,
  pictures,
  patients,
  lists,
  isNarrow,
}: {
  today: string;
  taken: ReturnType<typeof useTaken>;
  pictures: Pictures;
  patients: ReadonlyMap<number, PatientRow>;
  lists: CaptureLists | undefined;
  isNarrow: boolean;
}): readonly Column<Capture>[] {
  const who = (one: Capture): [string, string] => {
    if (!one.IsPatientSure) return ["Not known", "Nobody knows whose it is"];
    const row = patients.get(one.PatNum ?? 0);
    return row ? [nameOf(row), shortDate(row.Birthdate) || `#${row.PatNum}`] : [`#${one.PatNum}`, ""];
  };
  const when = (one: Capture): [string, string] => {
    const { day, time } = taken(one);
    // Without the column that has them.
    const more = isNarrow ? marks(one) : [];
    return [day === today ? time : `${dayWords(day, today)}, ${time}`, [takenFor(one), ...more].join(" · ")];
  };
  const by = (one: Capture): [string, string] => [userOf(one, lists), one.Computer || `Helper ${one.Helper}`];
  const two = ([first, second]: [string, string], isBold = false) => (
    <span className={styles.two}>
      {isBold ? <strong>{first}</strong> : <span>{first}</span>}
      <span>{second}</span>
    </span>
  );
  const marks = (one: Capture): string[] => {
    const days = daysBetween(taken(one).day, today);
    return [
      ...(days > LATE ? [`${days} days`] : []),
      ...(!isPart(one) ? [] : [one.MissingRows === null ? "Perhaps incomplete" : "Incomplete"]),
    ];
  };
  return [
    {
      id: "image",
      head: "Image",
      width: 84,
      text: () => "",
      show: ({ Image }) => <Small pictures={pictures} image={Image} />,
    },
    {
      id: "for",
      head: "Taken for",
      width: 140,
      grow: 2,
      isWrapped: true,
      text: (one) => who(one)[0],
      show: (one) => two(who(one), true),
    },
    {
      id: "taken",
      head: "Taken",
      width: 140,
      grow: 1,
      isWrapped: true,
      text: (one) => when(one)[0],
      show: (one) => two(when(one)),
    },
    {
      id: "by",
      head: "By",
      width: 110,
      grow: 1,
      isWrapped: true,
      text: (one) => by(one)[0],
      show: (one) => two(by(one)),
    },
    {
      id: "why",
      head: "Why it waits",
      width: 160,
      grow: 2,
      isWrapped: true,
      ...(isNarrow && { isExtra: true }),
      text: (one) => [cameWords(one), ...marks(one)].join(", "),
      show: (one) => (
        <span className={styles.two}>
          <span>{cameWords(one)}</span>
          <span className={styles.marks}>
            {marks(one).map((mark) => (
              <Mark key={mark} kind="attention">
                {mark}
              </Mark>
            ))}
          </span>
        </span>
      ),
    },
  ];
}
