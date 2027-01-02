// SPDX-License-Identifier: AGPL-3.0-or-later
// Before a series: into what, for whom, with which sensor. Only Start begins anything, and it is pressed on purpose.
import { useRouter } from "@tanstack/react-router";
import { type KeyboardEvent, useId, useMemo, useState } from "react";
import type { Beside } from "../../../api/helper";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { defsOf, type Lists } from "../../../app/lists";
import type { PatientRow } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate, useToday } from "../../../ui/dates";
import { ChoiceField, RadioField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { dayOf } from "../categories";
import styles from "./Before.module.css";
import { emptyOf, isPhotoMount, type Layout, layoutsOf, picturesOf, sensorsOf, type View } from "./slots";
import { type Begun, type Into, useStart } from "./useStart";
import { type Retake, useWanted } from "./useWanted";
import { Whose } from "./Whose";

export type CaptureLists = Lists<
  | "Defs"
  | "Prefs"
  | "UserOdPrefs"
  | "Providers"
  | "MountDefs"
  | "MountItemDefs"
  | "MountItemDefGuides"
  | "ImagingDevices"
>;

/** So many of the newest mounts are looked at, whether they have an empty slot. */
const MOUNTS = 5;
const SINGLE = "single";

interface BeforeProps {
  patNum: number;
  patient: PatientRow | undefined;
  module: Schemas["ImagesModule"];
  lists: CaptureLists;
  /** Undefined: this web server has nothing to do with helpers. */
  beside: Beside | undefined;
  onBegun: (begun: Begun) => void;
}

export function Before({ patNum, patient, module, lists, beside, onBegun }: BeforeProps) {
  const router = useRouter();
  const ask = useAsk();
  const today = useToday();
  const { missing } = useRights();
  const name = useId();
  const { start, makeOnly, isBusy, trouble } = useStart(patNum, onBegun);

  const layouts = useMemo(
    () => layoutsOf(lists.MountDefs, lists.MountItemDefs, lists.MountItemDefGuides),
    [lists.MountDefs, lists.MountItemDefs, lists.MountItemDefGuides],
  );
  const categories = defsOf(lists.Defs, "ImageCats");
  const ofXrays = categories.filter(({ ItemValue }) => ItemValue.includes("X"));
  const computer = beside?.Helper?.Computer;
  const sensors = computer === undefined ? [] : sensorsOf(lists.ImagingDevices, computer);
  const mounts = (module.Images ?? [])
    .filter((one) => one.MountNum !== undefined)
    .sort((one, other) => dayOf(other).localeCompare(dayOf(one)) || (other.MountNum ?? 0) - (one.MountNum ?? 0))
    .slice(0, MOUNTS);

  const wanted = useWanted(patNum);
  const wantedNumber = wanted.mount?.MountNum;

  const [ownChoice, setChoice] = useState<string | null>(null);
  const choice = ownChoice ?? (wantedNumber === undefined ? null : `mount ${wantedNumber}`);
  const [ownDevice, setDevice] = useState<number | null>(null);
  const [ownProvider, setProvider] = useState<number | null>(null);
  const [ownCategory, setCategory] = useState<number | null>(null);
  const layout = layouts.find(({ number }) => choice === `layout ${number}`);
  const mount = [wanted.mount, ...mounts].find((one) => one && choice === `mount ${one.MountNum}`);
  const device =
    sensors.find((one) => one.ImagingDeviceNum === ownDevice) ?? (sensors.length === 1 ? sensors[0] : undefined);
  const providers = lists.Providers.filter(({ IsHidden }) => !IsHidden);
  const usual = module.Capture?.ProvNumRadiograph ?? null;
  const provider = ownProvider ?? (lists.Providers.some(({ ProvNum }) => ProvNum === usual) ? usual : null);
  /** Only of the mount it was asked for in. */
  const retake = mount && mount === wanted.mount ? wanted.retake : undefined;
  const needsCategory = choice === SINGLE || (layout !== undefined && layout.category === null);
  const category = ownCategory ?? (ofXrays.length === 1 ? (ofXrays[0]?.DefNum ?? null) : null);

  const into = (): Into | null => {
    if (layout) return { is: "layout", number: layout.number, category: layout.category ?? category };
    if (mount) return { is: "mount", number: mount.MountNum ?? 0, ...(retake && { retake }) };
    return choice === SINGLE && category !== null ? { is: "single", category } : null;
  };
  const whyNoMount =
    choice === null
      ? "Choose a mount first."
      : needsCategory && category === null
        ? "Choose a category first."
        : undefined;
  const whyNot =
    computer === undefined
      ? "No helper is there."
      : (whyNoMount ??
        (!patient
          ? "The name isn't read yet."
          : !device
            ? sensors.length === 0
              ? "No sensor is set up for this computer."
              : "Choose the sensor first."
            : provider === null
              ? "Choose the provider first."
              : undefined));

  const onStart = async () => {
    const to = into();
    if (!to || !device || provider === null) return;
    const day = mount && dayOf(mount);
    if (mount && day !== today) {
      const isYes = await ask({
        title: "This mount wasn't made today",
        text: `${mount.Description || "The mount"} is of ${day ? shortDate(day) : "an unknown day"}. The new images go into it, among those of that day.`,
        yes: "Use this mount",
        isCareful: true,
      });
      if (!isYes) return;
    }
    void start(to, { device: device.ImagingDeviceNum, provider });
  };
  const radio = (value: string) => ({
    type: "radio",
    name,
    value,
    checked: choice === value,
    onChange: () => setChoice(value),
  });

  return (
    <div className={styles.page}>
      <PageHead
        title="Mount / Acquire"
        actions={<Button onPress={() => router.history.push(`/patients/${patNum}/images`)}>Cancel</Button>}
      />
      <div className={styles.both}>
        <div className={styles.what}>
          <fieldset className={styles.choices}>
            <legend>Mount</legend>
            {wanted.whyNot && (
              <div className={styles.whyNot}>
                <Bar kind="info">{wanted.whyNot}</Bar>
              </div>
            )}
            <div className={styles.layouts}>
              {layouts.map((one) => (
                <LayoutCard key={one.number} layout={one} radio={radio(`layout ${one.number}`)} />
              ))}
              <LayoutCard layout={single} radio={radio(SINGLE)} />
            </div>
            <GoOn
              first={wantedNumber}
              retake={wanted.retake}
              newest={mounts.map(({ MountNum = 0 }) => MountNum)}
              {...{ patNum, today, radio }}
            />
          </fieldset>
          <p className={styles.links}>
            <Link to="/images/unassigned">Unassigned Captures</Link>
          </p>
        </div>
        <section className={styles.who} aria-label="For whom and with what">
          <Whose patient={patient} patNum={patNum} isLarge />
          <ChoiceField
            label="Provider"
            value={provider}
            none="Choose"
            choices={lists.Providers.filter((one) => providers.includes(one) || one.ProvNum === provider).map(
              ({ ProvNum, Abbr, FName, LName }) => ({
                value: ProvNum,
                text: [FName, LName].filter(Boolean).join(" ") || Abbr,
              }),
            )}
            onChange={setProvider}
          />
          {needsCategory && (
            <ChoiceField
              label="Category"
              required
              value={category}
              none="Choose"
              choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
              onChange={setCategory}
            />
          )}
          <Helper beside={beside} />
          {computer !== undefined &&
            (sensors.length > 0 ? (
              <RadioField
                label="Device"
                value={device?.ImagingDeviceNum ?? null}
                choices={sensors.map(({ ImagingDeviceNum, Description, TwainName }) => ({
                  value: ImagingDeviceNum,
                  text: Description || TwainName,
                }))}
                onChange={setDevice}
              />
            ) : (
              <Bar kind="warning">
                {`No sensor is set up for this computer (${computer}). That is done in Setup > Imaging Devices.`}
              </Bar>
            ))}
          <div className={styles.start}>
            {retake && (
              <Bar kind="info">
                {retake.image
                  ? `Retake of slot ${retake.order}: Start puts its image beside the mount and takes only this slot again. Cancel keeps it where it is.`
                  : `Retake of slot ${retake.order}: its image lies beside the mount. Start takes only this slot.`}
              </Bar>
            )}
            {trouble && <Bar kind="danger">{trouble}</Bar>}
            <div onKeyDownCapture={noEnter}>
              <Button
                kind="primary"
                busy={isBusy}
                {...missing("ImageCreate")}
                {...(whyNot && { why: whyNot })}
                onPress={() => void onStart()}
              >
                {`Start X-rays for ${patient ? `${patient.FName} ${patient.LName}` : "..."}`}
              </Button>
            </div>
            <Button
              busy={isBusy}
              {...missing("ImageCreate")}
              {...(!layout ? { why: "Choose an empty mount first." } : whyNoMount && { why: whyNoMount })}
              onPress={() => {
                if (layout)
                  void makeOnly(layout.number, layout.category ?? category, (number) =>
                    router.history.push(`/patients/${patNum}/images?mount=${number}`),
                  );
              }}
            >
              Create Mount only
            </Button>
            <p className={styles.quiet}>
              Enter and a pedal don't press Start: use the mouse or the space bar. Look at the name first.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

/** A pedal is a keyboard that sends Enter, and a held key sends many. */
function noEnter(event: KeyboardEvent) {
  if (event.key !== "Enter" && !event.repeat) return;
  event.preventDefault();
  event.stopPropagation();
}

const single: Layout = {
  number: 0,
  name: "Single images",
  category: null,
  width: 400,
  height: 200,
  slots: [{ x: 130, y: 45, width: 140, height: 110 }],
};

function LayoutCard({ layout, radio }: { layout: Layout; radio: object }) {
  const { name, width, height, slots } = layout;
  return (
    <label className={styles.layout}>
      <input {...radio} />
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {slots.map((one) => (
          <rect key={`${one.x} ${one.y}`} x={one.x} y={one.y} width={one.width} height={one.height} />
        ))}
      </svg>
      <strong>{name}</strong>
      <span>
        {layout === single ? "No mount, one by one" : slots.length === 1 ? "1 slot" : `${slots.length} slots`}
      </span>
    </label>
  );
}

interface GoOnProps {
  /** The one that was open in Imaging, if it can be gone on with. It stands first, however old it is. */
  first: number | undefined;
  /** The first is there for one slot, also when it is full. */
  retake: Retake | undefined;
  newest: readonly number[];
  patNum: number;
  today: string;
  radio: (value: string) => object;
}

/** The one that was open, and the newest mounts that aren't full. Each is read by itself, as the list doesn't say how many slots they have. */
function GoOn({ first, retake, newest, ...more }: GoOnProps) {
  const numbers = first === undefined ? newest : [first, ...newest.filter((number) => number !== first)];
  if (numbers.length === 0) return null;
  return (
    <div className={styles.goOn}>
      <h2>Go on with a mount that isn't full</h2>
      <ul>
        {numbers.map((number) => (
          <MountRow key={number} number={number} retake={number === first ? retake : undefined} {...more} />
        ))}
      </ul>
      <p className={styles.quiet}>
        {`${first === undefined ? "Of" : "The one that was open in Imaging, and of"} the ${MOUNTS} newest mounts those with an empty slot for an X-ray.`}
      </p>
    </div>
  );
}

function MountRow({ number, retake, patNum, today, radio }: Omit<GoOnProps, "first" | "newest"> & { number: number }) {
  const { data } = useApi("getMountView", { Path: { MountNum: number } }, { shown: { PatNums: [patNum] } });
  const view: View | undefined = data?.data;
  if (view?.Mount.PatNum !== patNum || isPhotoMount(view)) return null;
  const all = picturesOf(view).length;
  const empty = emptyOf(view).length;
  if (empty === 0 && !retake) return null;
  const day = dayOf(view.Mount);
  return (
    <li>
      <label className={styles.row}>
        <input {...radio(`mount ${number}`)} />
        <span>{view.Mount.Description || "Mount"}</span>
        <span>{day && shortDate(day)}</span>
        <span>{`${all - empty} of ${all}`}</span>
        {retake && <Mark kind="accent">{`Retake: slot ${retake.order}`}</Mark>}
        {day !== today && <Mark kind="attention">Not made today: it asks first</Mark>}
      </label>
    </li>
  );
}

function Helper({ beside }: { beside: Beside | undefined }) {
  if (!beside)
    return (
      <Bar kind="info">
        <strong>No sensor computers are set up here.</strong> X-rays are taken in the Windows app. A mount can be made
        here.
      </Bar>
    );
  if (beside.Helper) return null;
  return (
    <div className={styles.pair}>
      <Bar kind="warning">
        <strong>No helper is paired with this browser.</strong> It is the small program that talks to the sensor.
        Without it no X-ray can be taken here.
      </Bar>
      <h2>How to pair it</h2>
      <ol>
        <li>Look for the helper's sign beside the clock of this computer. A click on it shows a code.</li>
        <li>
          Open <Link to="/setup/this-computer">This computer</Link> and type the code.
        </li>
      </ol>
    </div>
  );
}
