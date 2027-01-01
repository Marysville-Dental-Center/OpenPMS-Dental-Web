// SPDX-License-Identifier: AGPL-3.0-or-later
// What holds only for the computer that one sits at (FormPrinterSetup.cs, FormImagingSetup.cs, FormCameraSettings.cs): as far as a browser
// and the web server have it today.
import { Link } from "@tanstack/react-router";
import { type Density, setDensity, useDensity } from "../../../app/density";
import { useSession } from "../../../app/session";
import { Card } from "../../../ui/Card";
import { Segments } from "../../../ui/Segments";
import styles from "../Setup.module.css";

const densities: readonly { value: Density; text: string; about: string }[] = [
  { value: "compact", text: "Compact", about: "More on the screen: for the front desk, with a mouse." },
  { value: "comfortable", text: "Comfortable", about: "For most computers." },
  { value: "touch", text: "Large", about: "For a tablet: nothing that one taps is small." },
];

export function ThisComputer() {
  const now = useDensity();
  const { session } = useSession();
  const workstation = session?.Workstation;
  return (
    <>
      <div>
        <h2>This computer</h2>
        <p className={styles.quiet}>What holds only for the computer that you sit at, and for this browser.</p>
      </div>
      <Card title="How close things stand">
        <div className={styles.line}>
          <Segments label="How close things stand" value={now} segments={densities} onChange={setDensity} />
        </div>
        <p className={styles.quiet}>{densities.find(({ value }) => value === now)?.about}</p>
      </Card>
      {workstation && (
        <Card title="Who uses it">
          <dl className={styles.facts}>
            <div>
              <dt>Known as</dt>
              <dd>{workstation.Name}</dd>
            </div>
            <div>
              <dt>Used by</dt>
              <dd>{workstation.IsShared ? "Many people" : "One person"}</dd>
            </div>
          </dl>
        </Card>
      )}
      <Card title="Printers and scanners">
        <p>The browser prints, to any printer of this computer: you choose it in the browser's own window each time.</p>
        <p>
          Those in the practice's network stand in{" "}
          <Link to="/setup/this-computer" search={{ view: "network" }}>
            Scanners and Printers
          </Link>
          .
        </p>
        <p className={styles.quiet}>
          Still to come: which printer takes which paper at this computer. In the Windows app each computer has its own.
        </p>
      </Card>
      <Card title="Images">
        <p>Images come as files. A tablet offers its camera where one chooses a file.</p>
        <p className={styles.quiet}>
          Still to come: X-ray sensors, by a helper program beside the browser. Until then X-rays are taken in the
          Windows app.
        </p>
      </Card>
    </>
  );
}
