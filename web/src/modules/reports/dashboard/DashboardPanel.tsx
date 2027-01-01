// SPDX-License-Identifier: AGPL-3.0-or-later
// A dashboard of a patient: what the practice put on it, where it put it (UserControlDashboardWidget). Nothing is entered here, and it stays beside
// whatever page one goes to.
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useFile } from "../../../app/files";
import { defsOf, isPrefOn, type Lists, useLists } from "../../../app/lists";
import { NotRead } from "../../../app/NotRead";
import { nameOf, usePatients } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useSession } from "../../../app/session";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { fromArgb } from "../../../ui/colors";
import { shortDate, timeText } from "../../../ui/dates";
import type { Column } from "../../../ui/grid/arrange";
import { Grid } from "../../../ui/grid/Grid";
import { Status } from "../../../ui/Mark";
import { showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { Loading } from "../../../ui/States";
import { ToothChartWords } from "../../../ui/tooth-chart/ToothChartWords";
import styles from "./Dashboard.module.css";
import { needed, teethOf } from "./teeth";
import { type VisitLine, visitsOf } from "./visits";

type Facts = Schemas["PatientDashboard"];
type Field = Schemas["SheetFieldDef"];

/** What is asked again by itself when something of the patient changed, as the API says it for this read. */
export function DashboardPanel({
  PatNum,
  SheetDefNum,
  onClose,
}: {
  PatNum: number;
  SheetDefNum: number;
  onClose: () => void;
}) {
  const { rows } = usePatients([PatNum]);
  const layout = useApi("getSheetDefWhole", { Path: { SheetDefNum } }, { old: { types: ["sheetdef.*"] } });
  const facts = useApi("getPatientDashboard", { Path: { PatNum }, Query: { SheetDefNum } });
  const def = layout.data?.data;
  const shown = facts.data?.data;
  const error = (!shown && facts.error) || (!def && layout.error);
  return (
    <Panel
      title={def?.SheetDef.Description || "Patient Dashboard"}
      about={rows?.[0] && nameOf(rows[0])}
      message={
        shown && facts.error ? (
          <Bar kind="warning">{`${troubleOf(facts.error).title} What stands here may be older.`}</Bar>
        ) : undefined
      }
      buttons={
        <Button busy={facts.isFetching} onPress={() => void facts.refetch()}>
          Refresh
        </Button>
      }
      onClose={onClose}
    >
      {error ? (
        <NotRead
          error={error}
          onRetry={() => {
            if (facts.error) void facts.refetch();
            if (layout.error) void layout.refetch();
          }}
        />
      ) : def && shown ? (
        <Layout def={def} facts={shown} />
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Layout({ def: { SheetDef, Fields }, facts }: { def: Schemas["SheetDefWhole"]; facts: Facts }) {
  // Read from the top, and not in the order in which somebody put them there.
  const inOrder = useMemo(
    () => Fields.toSorted((one, other) => (one.YPos ?? 0) - (other.YPos ?? 0) || (one.XPos ?? 0) - (other.XPos ?? 0)),
    [Fields],
  );
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls in itself, so the keyboard must reach it
    <section className={styles.scroll} tabIndex={0} aria-label="What the practice put on this dashboard">
      <div className={styles.layout} style={{ width: SheetDef.Width, height: SheetDef.Height }}>
        {inOrder.map((field) => (
          <One key={field.SheetFieldDefNum} field={field} facts={facts} />
        ))}
      </div>
    </section>
  );
}

/** Black is the color of all text, also where that isn't black. */
const inkOf = (field: Field): string | undefined =>
  (field.ItemColor ?? 0) & 0xffffff ? fromArgb(field.ItemColor ?? 0) : undefined;

function One({ field, facts }: { field: Field; facts: Facts }) {
  const { XPos: left = 0, YPos: top = 0, Width: width = 0, Height: height = 0 } = field;
  if (field.FieldType === "Line" || field.FieldType === "Rectangle") {
    const stroke = inkOf(field) ?? "currentColor";
    return (
      <svg
        className={styles.line}
        style={{ left, top, width: Math.max(1, width), height: Math.max(1, height) }}
        aria-hidden="true"
      >
        {field.FieldType === "Line" ? (
          <line x1={0} y1={0} x2={width} y2={height} stroke={stroke} />
        ) : (
          <rect width={width} height={height} fill="none" stroke={stroke} />
        )}
      </svg>
    );
  }
  const part = partOf(field, facts);
  return (
    part && (
      <div className={styles.field} style={{ left, top, width, height }}>
        {part}
      </div>
    )
  );
}

function partOf(field: Field, facts: Facts) {
  const isOfField = (one: { SheetFieldDefNum: number }) => one.SheetFieldDefNum === field.SheetFieldDefNum;
  switch (field.FieldType) {
    case "StaticText": {
      const text = facts.Texts?.find(isOfField)?.FieldValue;
      return text && <Words field={field} text={text} />;
    }
    case "PatImage":
      return <Picture DocNum={facts.Pictures?.find(isOfField)?.Picture?.DocNum} />;
    case "Grid":
      return <Visits of={facts} />;
    case "Special":
      switch (field.FieldName) {
        case "toothChart":
          return <Teeth of={facts} />;
        case "toothChartLegend":
          return <Legend />;
        case "individualInsurance":
          return <Insurance of={facts} isFamily={false} />;
        case "familyInsurance":
          return <Insurance of={facts} isFamily />;
      }
  }
  return null;
}

/** The size of letters is in points, as in the layout. */
const Words = ({ field, text }: { field: Field; text: string }) => (
  <p
    className={styles.text}
    style={{
      fontFamily: `"${(field.FontName || "Arial").replaceAll('"', "")}", "Liberation Sans", var(--font)`,
      fontSize: `${field.FontSize || 8}pt`,
      fontWeight: field.FontIsBold ? "bold" : undefined,
      textAlign: field.TextAlign === "Right" ? "right" : field.TextAlign === "Center" ? "center" : "left",
      color: inkOf(field),
    }}
  >
    {text}
  </p>
);

/** An address for a picture in memory, until another one comes or the part goes away. */
function useAddressOf(file: Blob | null): string | null {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const made = URL.createObjectURL(file);
    setAddress(made);
    return () => {
      setAddress(null);
      URL.revokeObjectURL(made);
    };
  }, [file]);
  return address;
}

/** A picture of the teeth, as in the Windows app: nothing is chosen on it. Who can't see it hears what stands on them. */
function Teeth({ of }: { of: Facts }) {
  const { UserNum } = useSession().session.User;
  const { lists, error } = useLists(...needed);
  const content = useMemo(() => lists && teethOf(of, lists, UserNum), [of, lists, UserNum]);
  const [picture, setPicture] = useState<{ file: Blob | null; why: string } | null>(null);
  useEffect(() => {
    if (!content) return;
    let isHere = true;
    void import("../../../ui/tooth-chart/picture")
      .then(({ pictureOf }) => pictureOf(content))
      .then(
        (file) => isHere && setPicture({ file, why: "" }),
        () => isHere && setPicture({ file: null, why: "The tooth chart couldn't be drawn" }),
      );
    return () => {
      isHere = false;
    };
  }, [content]);
  const address = useAddressOf(picture?.file ?? null);
  return (
    <>
      {address ? (
        <img src={address} alt="Tooth chart" className={styles.picture} />
      ) : (
        <p className={styles.nothing}>{error && !lists ? troubleOf(error).title : (picture?.why ?? "")}</p>
      )}
      {content && (
        <div className="only-read">
          <ToothChartWords content={content} />
        </div>
      )}
    </>
  );
}

function Picture({ DocNum }: { DocNum: number | undefined }) {
  const { file, error, isReading } = useFile("getDocumentThumbnail", DocNum ? { Path: { DocNum } } : null);
  const address = useAddressOf(file);
  if (address) return <img src={address} alt="The patient" className={styles.picture} />;
  return <p className={styles.nothing}>{isReading ? "" : error ? "The picture couldn't be read" : "No picture"}</p>;
}

const places = [
  ["Planned", 0],
  ["Completed", 1],
  ["Existing, current provider", 2],
  ["Existing, other provider", 3],
  ["Referred", 4],
  ["Condition", 16],
] as const;
function Legend() {
  const { lists } = useLists("Defs");
  const colors = lists && defsOf(lists.Defs, "ChartGraphicColors", { withHidden: true });
  return (
    <ul className={styles.legend} aria-label="Colors of the tooth chart">
      {places.map(([name, place]) => (
        <li key={name}>
          <Status color={fromArgb(colors?.[place]?.ItemColor ?? 0)}>{name}</Status>
        </li>
      ))}
    </ul>
  );
}

const moneyOf = (dollars: number | null | undefined): string =>
  typeof dollars === "number" ? showMoney(toCents(dollars)) : "";

const ofFamily = [
  ["Annual Max", "FamilyAnnualMax"],
  ["Fam Ded", "FamilyDeductible"],
] as const;
const ofOne = [
  ["Annual Max", "AnnualMax"],
  ["Deductible", "Deductible"],
  ["Ded Remain", "DeductibleRemaining"],
  ["Ins Used", "InsUsed"],
  ["Pending", "PendingInsEst"],
  ["Remain", "Remaining"],
] as const;

function Insurance({ of: { Coverages = [] }, isFamily }: { of: Facts; isFamily: boolean }) {
  const [first, second] = Coverages;
  return (
    <div className={styles.insurance}>
      <table>
        <caption>{isFamily ? "Family Insurance" : "Individual Insurance"}</caption>
        <thead>
          <tr>
            <td />
            <th scope="col">Primary</th>
            <th scope="col">Secondary</th>
          </tr>
        </thead>
        <tbody>
          {(isFamily ? ofFamily : ofOne).map(([name, member]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{moneyOf(first?.[member])}</td>
              <td>{moneyOf(second?.[member])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Visits({ of }: { of: Facts }) {
  const { lists } = useLists("Defs", "Providers", "Clinics", "Prefs");
  const { day: today } = useNow();
  const router = useRouter();
  const rows = useMemo(() => visitsOf(of.Appointments ?? [], today), [of.Appointments, today]);
  const columns = useMemo(() => lists && columnsOf(lists), [lists]);
  if (!columns) return <Loading />;
  return (
    <div className={styles.list}>
      <Grid
        label="Appointments"
        rows={rows}
        columns={columns}
        rowKey={({ one }) => one.AptNum}
        onOpen={({ one }) => router.history.push(`/appointments/${one.AptNum}`)}
        keepsOrder
        startsCompact
        empty="No appointments."
      />
    </div>
  );
}

/** "2027-01-12T09:10:00" is 9:10 AM. Times of appointments are the practice's as they are. */
function clockOf(time: string | null | undefined): string {
  const [hours = 0, minutes = 0] = (time ?? "").slice(11, 16).split(":").map(Number);
  return time ? timeText(hours * 60 + minutes) : "";
}

function columnsOf(lists: Lists<"Defs" | "Providers" | "Clinics" | "Prefs">): readonly Column<VisitLine>[] {
  const colors = defsOf(lists.Defs, "ProgNoteColors", { withHidden: true });
  const hasClinics = !isPrefOn(lists.Prefs, "EasyNoClinics");
  const timeOf = ({ one, hasDay }: VisitLine) => (hasDay ? one.AptDateTime : null);
  return [
    {
      id: "status",
      head: "Appt Status",
      width: 120,
      text: ({ status }) => status,
      // The color is the ground that the Windows app gives the whole row.
      show: ({ status, ink }) => <Status color={fromArgb(colors[ink + 1]?.ItemColor ?? 0)}>{status}</Status>,
    },
    {
      id: "provider",
      head: "Prov",
      width: 56,
      text: ({ one }) => lists.Providers.find(({ ProvNum }) => ProvNum === one.ProvNum)?.Abbr ?? "",
    },
    ...(hasClinics
      ? [
          {
            id: "clinic",
            head: "Clinic",
            width: 80,
            text: ({ one }: VisitLine) =>
              lists.Clinics.find(({ ClinicNum }) => ClinicNum === one.ClinicNum)?.Abbr ?? "",
          },
        ]
      : []),
    { id: "date", head: "Date", width: 84, text: (row) => shortDate(timeOf(row)?.slice(0, 10)) },
    { id: "time", head: "Time", width: 76, text: (row) => clockOf(timeOf(row)) },
    { id: "minutes", head: "Min", width: 44, align: "right", text: ({ one }) => String(one.Pattern.length * 5) },
    { id: "procedures", head: "Procedures", width: 150, grow: 1, text: ({ one }) => one.ProcDescript },
    { id: "note", head: "Notes", width: 220, grow: 1, text: ({ one }) => one.Note },
  ];
}
