// SPDX-License-Identifier: AGPL-3.0-or-later
// Which scanner, and how it scans: only what it says itself that it can do. What was chosen last stays until one signs out.
import { useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { currentSession } from "../../../api/client";
import {
  type ListedScanner,
  readScanners,
  readScanSources,
  type ScanColor,
  type ScanSource,
  type ScanWanted,
} from "../../../api/scans";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { ChoiceField, Fields } from "../../../ui/Field";
import { Section } from "../../../ui/Panel";
import { Failed, Loading } from "../../../ui/States";
import { remember, remembered } from "../remembered";
import { fitting, type Settings, sourceWords } from "./pages";
import styles from "./Scan.module.css";
import { isRunning, type Scanning } from "./useScan";

const colorWords: Record<ScanColor, string> = { BlackAndWhite: "Black and white", Gray: "Gray", Color: "Color" };
const sizes = (["Letter", "Legal", "A4"] as const).map((value) => ({ value, text: value }));

/** The one that Setup has for this computer, else the first. */
const firstOf = (scanners: readonly ListedScanner[]): string | undefined => {
  const here = currentSession()?.Workstation.Name;
  return (scanners.find(({ FirstFor }) => here !== undefined && FirstFor.includes(here)) ?? scanners[0])?.Id;
};

export function Scanner({ work, hasPages }: { work: Scanning; hasPages: boolean }) {
  const now = useSyncExternalStore(work.subscribe, work.shown);
  const [last, setLast] = useState(remembered().scan);
  const [isOpen, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ["app scanners"],
    queryFn: ({ signal }) => readScanners({ signal }),
    staleTime: 0,
    gcTime: 0,
  });
  const scanner = list.data && (list.data.find(({ Id }) => Id === last.scanner)?.Id ?? firstOf(list.data));
  const offered = useQuery({
    queryKey: ["app scanner", scanner],
    queryFn: ({ signal }) => readScanSources(scanner ?? "", { signal }),
    enabled: scanner !== undefined,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const change = (more: Partial<typeof last>) => {
    const next = { ...last, ...more };
    setLast(next);
    remember({ scan: next });
  };
  if (!list.data) {
    const trouble = list.error && troubleOf(list.error);
    return trouble ? (
      <Failed title={trouble.title} request={trouble.request} onRetry={() => void list.refetch()}>
        <p>{trouble.text}</p>
      </Failed>
    ) : (
      <Loading />
    );
  }
  if (scanner === undefined)
    return (
      <Bar kind="info">
        No scanner in the network is set up yet. What was scanned in another way comes in with Import.
      </Bar>
    );
  const sources = offered.data;
  const settings = sources && fitting(sources, last);
  const isAtWork = isRunning(now);
  const trouble = offered.error && !offered.isFetching ? troubleOf(offered.error) : null;
  /** Once pages come they need the room, and the scanner stands in one line. */
  const isBrief = (hasPages || isAtWork) && !isOpen && sources !== undefined && settings !== undefined;
  const begin = () => {
    const source = settings && sources?.[settings.source];
    if (!source) return;
    const { Source, IsBothSides } = source;
    const { color, resolution } = settings;
    setOpen(false);
    void work.begin(scanner, { Source, IsBothSides, Size: last.size, Color: color, Resolution: resolution });
  };
  return (
    <Section title="Scanner">
      {isBrief ? (
        <p className={styles.acts}>
          {[
            list.data.find(({ Id }) => Id === scanner)?.Name,
            ...sources.slice(settings.source, settings.source + 1).map(sourceWords),
            colorWords[settings.color],
            `${settings.resolution} dots per inch`,
            last.size,
          ].join(" · ")}
          {!isAtWork && (
            <Button kind="link" onPress={() => setOpen(true)}>
              Change
            </Button>
          )}
        </p>
      ) : (
        <Fields>
          <ChoiceField
            label="Which one"
            isWide
            value={scanner}
            choices={list.data.map(({ Id, Name }) => ({ value: Id, text: Name }))}
            readOnly={isAtWork}
            onChange={(Id) => change({ scanner: Id })}
          />
          {sources && settings && <How {...{ sources, settings, change, isAtWork }} size={last.size} />}
        </Fields>
      )}
      {trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void offered.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : !sources ? (
        <Loading>Asking the scanner</Loading>
      ) : !settings ? (
        <Bar kind="warning">This scanner offers nothing that can be shown here.</Bar>
      ) : (
        <span className={styles.acts}>
          <Button kind={hasPages ? "plain" : "primary"} busy={isAtWork || now.doing !== null} onPress={begin}>
            {isAtWork ? "Scanning" : hasPages ? "Scan more" : "Start"}
          </Button>
          {isAtWork && (
            <Button busy={now.doing !== null} onPress={() => void work.stop()}>
              Stop
            </Button>
          )}
        </span>
      )}
    </Section>
  );
}

function How({
  sources,
  settings,
  size,
  isAtWork,
  change,
}: {
  sources: readonly ScanSource[];
  settings: Settings;
  size: ScanWanted["Size"];
  isAtWork: boolean;
  change: (more: Partial<Settings & { size: ScanWanted["Size"] }>) => void;
}) {
  const colors = sources[settings.source]?.Colors ?? [];
  const resolutions = colors.find(({ Color }) => Color === settings.color)?.Resolutions ?? [];
  return (
    <>
      <ChoiceField
        label="Pages from"
        value={settings.source}
        choices={sources.map((one, at) => ({ value: at, text: sourceWords(one) }))}
        readOnly={isAtWork}
        onChange={(source) => change({ source })}
      />
      <ChoiceField
        label="Color"
        value={settings.color}
        choices={colors.map(({ Color }) => ({ value: Color, text: colorWords[Color] }))}
        readOnly={isAtWork}
        onChange={(color) => change({ color })}
      />
      <ChoiceField
        label="Dots per inch"
        value={settings.resolution}
        choices={resolutions.map((value) => ({ value, text: String(value) }))}
        readOnly={isAtWork}
        onChange={(resolution) => change({ resolution })}
      />
      <ChoiceField
        label="Paper"
        value={size}
        choices={sizes}
        readOnly={isAtWork}
        onChange={(size) => change({ size })}
      />
    </>
  );
}
