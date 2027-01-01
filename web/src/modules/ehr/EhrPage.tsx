// SPDX-License-Identifier: AGPL-3.0-or-later
// EHR of a patient (docs/pages/ehr.md): a list at the left, and the chosen part of it at the right.
import { useAddress } from "../../app/address";
import type { PageProps } from "../../app/built";
import { Link } from "../../app/Link";
import { useLists } from "../../app/lists";
import { useOpening } from "../../app/opening";
import { useOpenPanel } from "../../app/panels";
import { usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useMedia } from "../../app/useMedia";
import { Button } from "../../ui/Button";
import { Card, PageHead } from "../../ui/Card";
import { ChoiceField } from "../../ui/Field";
import { MenuButton } from "../../ui/Menu";
import { Empty, Failed, Loading } from "../../ui/States";
import { Amendments } from "./Amendments";
import { CarePlans } from "./CarePlans";
import styles from "./Ehr.module.css";
import { Encounters } from "./Encounters";
import { Events } from "./Events";
import { type Part, partOf, parts } from "./ehr";
import { ElectronicCopy, Interventions, Measures, NotPerformedItems, Orders2011, Reminders } from "./Lists";
import { Vaccines } from "./Vaccines";

export function EhrPage({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <h1 className="only-read">EHR</h1>
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient.</p>
      </Empty>
    </>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const opening = useOpening(PatNum);
  const openPanel = useOpenPanel();
  const [address, setAddress] = useAddress();
  const part = partOf(address.part);
  const { lists } = useLists("Providers");
  const patient = usePatients([PatNum]).rows?.[0];
  const isNarrow = useMedia("(max-width: 800px)");
  const provider = lists?.Providers.find((one) => one.ProvNum === patient?.PriProv);
  const go = (to: string) => setAddress({ part: to });
  const trouble = opening.error ? troubleOf(opening.error) : null;
  return (
    <div className={styles.page}>
      <PageHead
        title="EHR"
        about={
          opening.isOpen && provider
            ? `Provider for this patient: ${[provider.Abbr, [provider.FName, provider.LName].filter(Boolean).join(" ")].filter(Boolean).join(" - ")}`
            : undefined
        }
        actions={
          <MenuButton
            icon="more"
            iconOnly
            iconAfter={undefined}
            entries={[
              { text: "Edit Events", isChecked: part === "events", onSelect: () => go("events") },
              {
                text: "Decision support and education resources",
                onSelect: () => void openPanel("decision-support", { PatNum }),
              },
            ]}
          >
            More about the EHR
          </MenuButton>
        }
      />
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={opening.retry}>
          {trouble.text}
        </Failed>
      ) : !opening.isOpen ? (
        <Loading />
      ) : (
        <div className={styles.both}>
          {isNarrow ? (
            <ChoiceField
              label="Part"
              value={part === "events" ? null : part}
              none="Edit Events"
              choices={parts.map((one) => ({
                value: one.id as string,
                text: "waits" in one ? `${one.name} (in the Windows app)` : one.name,
              }))}
              onChange={go}
            />
          ) : (
            <nav className={styles.nav} aria-label="Parts of the EHR">
              <ul>
                {parts.map((one) => (
                  <li key={one.id}>
                    <button
                      type="button"
                      className={styles.part}
                      aria-current={one.id === part ? "true" : undefined}
                      onClick={() => go(one.id)}
                    >
                      {one.name}
                      {"waits" in one && <small>In the Windows app</small>}
                    </button>
                  </li>
                ))}
                <li>
                  <Link className={styles.part} to={`/patients/${PatNum}/labs`}>
                    Lab Orders
                  </Link>
                </li>
              </ul>
            </nav>
          )}
          <div className={styles.main}>
            <Chosen
              part={part}
              PatNum={PatNum}
              PriProv={patient?.PriProv || null}
              about={{ ClinicNum: patient?.ClinicNum || null, Age: patient?.Age ?? null }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Chosen({
  part,
  PatNum,
  PriProv,
  about,
}: {
  part: Part;
  PatNum: number;
  PriProv: number | null;
  about: Parameters<typeof Vaccines>[0]["about"];
}) {
  switch (part) {
    case "vaccines":
      return <Vaccines PatNum={PatNum} about={about} />;
    case "amendments":
      return <Amendments PatNum={PatNum} />;
    case "encounters":
      return <Encounters PatNum={PatNum} PriProv={PriProv} />;
    case "care-plans":
      return <CarePlans PatNum={PatNum} />;
    case "reminders":
      return <Reminders PatNum={PatNum} />;
    case "electronic-copy":
      return <ElectronicCopy PatNum={PatNum} />;
    case "interventions":
      return <Interventions PatNum={PatNum} />;
    case "not-performed":
      return <NotPerformedItems PatNum={PatNum} />;
    case "orders-2011":
      return <Orders2011 PatNum={PatNum} />;
    case "measures":
      return <Measures PatNum={PatNum} />;
    case "education":
      return <Education PatNum={PatNum} />;
    case "events":
      return <Events PatNum={PatNum} />;
    default: {
      const one = parts.find((each) => each.id === part);
      return (
        <Card title={one?.name ?? ""}>
          <p>
            <b>In the Windows app.</b> {one && "waits" in one && one.waits} There it is under Chart &gt; EHR.
          </p>
        </Card>
      );
    }
  }
}

/** They stand with decision support, beside the page, so that they can be given out from anywhere in the chart. */
function Education({ PatNum }: { PatNum: number }) {
  const openPanel = useOpenPanel();
  return (
    <Card
      title="Education Resources"
      actions={
        <Button kind="primary" onPress={() => void openPanel("decision-support", { PatNum })}>
          Open
        </Button>
      }
    >
      <p>The links that fit this patient, and what was given before.</p>
    </Card>
  );
}
