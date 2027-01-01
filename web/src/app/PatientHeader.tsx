// SPDX-License-Identifier: AGPL-3.0-or-later
// Whose record it is, the same on each page of a patient: who, what one does for them from anywhere, and the seven tabs.
import { useLocation, useRouter } from "@tanstack/react-router";
import { Button } from "../ui/Button";
import { shortDate } from "../ui/dates";
import { Icon } from "../ui/Icon";
import { Face, Mark } from "../ui/Mark";
import { MenuButton } from "../ui/Menu";
import { Tabs } from "../ui/Tabs";
import { CallButton, useCallEntry } from "./call";
import { PanelLater, panelCode } from "./PanelLater";
import { PatientAlerts } from "./PatientAlerts";
import styles from "./PatientHeader.module.css";
import { PatientPicture } from "./PatientPicture";
import { useSidePanel } from "./panel";
import { useOpenPanel } from "./panels";
import { lettersOf, nameOf, usePatient, usePatients, usePictureOf } from "./patient";
import { addressFor, patientTabs, placeAt, placeOf, tabAt } from "./places";
import { narrow, phone as onPhone, useMedia } from "./useMedia";

const dashboards = panelCode<{ PatNum: number }>(() => import("./Dashboards"));

/** These need the height for themselves. */
const tall: ReadonlySet<string> = new Set(["Chart", "Imaging"]);

export function PatientHeader({
  PatNum,
  tab: given,
  isScrolled,
  onSelectPatient,
}: {
  PatNum: number;
  /** For a page whose address doesn't say under which tab it stands. */
  tab?: string | undefined;
  /** The page below is scrolled: one line is enough. */
  isScrolled: boolean;
  onSelectPatient: () => void;
}) {
  const router = useRouter();
  const openPanel = useOpenPanel();
  const { open } = useSidePanel();
  const { follows, setFollows } = usePatient();
  const address = useLocation({ select: (location) => location.href });
  const place = useLocation({ select: (location) => placeAt(location.pathname)?.place });
  const own = useLocation({ select: (location) => tabAt(location.pathname) });
  const tab = given ?? own;
  const { rows, isError } = usePatients([PatNum]);
  const row = rows?.[0];
  const picture = usePictureOf(PatNum);
  const isNarrow = useMedia(narrow);
  const isPhone = useMedia(onPhone);
  const isSmall = isScrolled || tall.has(placeOf(tab ?? "")?.area ?? "");
  const isShort = isSmall || isPhone;
  const callEntry = useCallEntry();
  const phone = row?.WirelessPhone || row?.HmPhone || row?.WkPhone;
  const messages = [
    { text: "Text", icon: "text", onSelect: () => void openPanel("text-message", { PatNum }) },
    { text: "Email", icon: "mail", onSelect: () => void openPanel("email-compose", { PatNum }) },
    { text: "Letter", icon: "letter", onSelect: () => void openPanel("letters", { PatNum }) },
  ] as const;
  const appointments = addressFor("patient-appointments", "", PatNum) ?? "/";
  return (
    <section
      aria-label="Patient"
      className={`${styles.patient} ${isSmall ? styles.small : ""} ${follows ? "" : styles.stays}`}
    >
      <div className={styles.line}>
        <PatientPicture
          DocNum={picture}
          size={isSmall ? "smallFace" : "face"}
          none={<Face letters={row ? lettersOf(`${row.FName} ${row.LName}`) : ""} size={isSmall ? "small" : "large"} />}
        />
        <div className={styles.who}>
          <p className={styles.name}>
            {!follows && <Icon name="pin" />}
            <strong>{row ? nameOf(row) : isError ? "The name couldn't be read" : ""}</strong>
            <Button
              kind="subtle"
              icon="down"
              iconOnly
              onPress={onSelectPatient}
              aria={{ "aria-keyshortcuts": "Control+P" }}
            >
              Select Patient
            </Button>
            {row && row.PatStatus !== "Patient" && <Mark kind="attention">{row.PatStatus}</Mark>}
          </p>
          <p className={styles.about}>
            {[row?.Age && `${row.Age} years`, row?.Birthdate && shortDate(row.Birthdate), phone, `#${PatNum}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {!isShort && <PatientAlerts PatNum={PatNum} isSmall={false} />}
        </div>
        {/* The Chart has them beside the teeth. */}
        {isSmall && !isPhone && place?.id !== "chart" && <PatientAlerts PatNum={PatNum} isSmall />}
        <div className={styles.actions}>
          {!follows && (
            <Button kind="subtle" icon="pinOff" onPress={() => setFollows(true)}>
              Stays on this patient
            </Button>
          )}
          {!isPhone && (
            <>
              <CallButton
                iconOnly={isNarrow || isSmall}
                {...(row && { who: nameOf(row) })}
                numbers={[
                  { name: "Mobile", number: row?.WirelessPhone },
                  { name: "Home", number: row?.HmPhone },
                  { name: "Work", number: row?.WkPhone },
                ]}
              />
              <MenuButton icon="chat" iconOnly={isNarrow || isSmall} entries={messages}>
                Message
              </MenuButton>
            </>
          )}
          {!isShort && <Button onPress={() => void openPanel("commlog", { PatNum })}>Add note</Button>}
          {!isShort && (
            <Button
              kind={place?.id === "overview" ? "primary" : "plain"}
              onPress={() => router.history.push(appointments)}
            >
              Schedule
            </Button>
          )}
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              ...(isPhone ? [{ ...callEntry(phone, row && nameOf(row)), icon: "call" } as const, ...messages] : []),
              ...(isShort
                ? ([
                    { text: "Add note", icon: "edit", onSelect: () => void openPanel("commlog", { PatNum }) },
                    { text: "Schedule", icon: "appointments", onSelect: () => router.history.push(appointments) },
                  ] as const)
                : []),
              {
                text: "Patient Dashboards",
                onSelect: () =>
                  void open(<PanelLater title="Patient Dashboards" code={dashboards} inputs={{ PatNum }} />, {
                    name: `dashboards ${PatNum}`,
                  }),
              },
              { text: "Popups", icon: "popup", onSelect: () => void openPanel("popups", { PatNum }) },
              {
                text: "Communication",
                icon: "history",
                onSelect: () => router.history.push(addressFor("communication", "", PatNum) ?? "/"),
              },
              "line",
              {
                text: "Open in its own window",
                icon: "open",
                onSelect: () => window.open(address, "_blank", "popup,width=1100,height=800"),
              },
              "line",
              { text: "Follow the selected patient", isChecked: follows, onSelect: () => setFollows(true) },
              { text: "Stay on this patient", isChecked: !follows, onSelect: () => setFollows(false) },
            ]}
          >
            More for this patient
          </MenuButton>
        </div>
      </div>
      {/* In a line of their own: beside the name there is no room for a warning. */}
      {isPhone && place?.id !== "chart" && <PatientAlerts PatNum={PatNum} isSmall={false} />}
      <Tabs
        label="Patient's pages"
        tabs={patientTabs.map(({ name, place: id, icon }) => ({
          text: name,
          icon,
          address: addressFor(id, "", PatNum) ?? "/",
        }))}
        now={addressFor(tab ?? "", "", PatNum) ?? undefined}
        onGo={(to) => router.history.push(to)}
      />
    </section>
  );
}
