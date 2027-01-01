// SPDX-License-Identifier: AGPL-3.0-or-later
// Around the page Imaging: what the server has made ready stands above the images, and the page for one of them takes their place. With a server
// that can't there is nothing of it, and nothing is asked for.
import { type ReactNode, useState } from "react";
import { useAddress } from "../../../app/address";
import { Loading } from "../../../ui/States";
import { Adjust, type Wanted } from "./Adjust";
import { SharingProvider } from "./marks";
import { peopleOf, Ready } from "./Ready";
import readyStyles from "./Ready.module.css";
import { useCanShare, useShares } from "./server";

/** `?comparison=4`, or `?compare=58,61` for two images of somebody's choice. Numbers only. */
export function wantedIn({ comparison, compare }: Readonly<Record<string, string | undefined>>): Wanted | null {
  if (comparison && /^\d+$/.test(comparison)) return { ComparisonNum: Number(comparison) };
  const two = /^(\d+),(\d+)$/.exec(compare ?? "");
  return two ? { CompareDocNums: [Number(two[1]), Number(two[2])] } : null;
}

export function BeforeAfter({ patNum, children }: { patNum: number; children: ReactNode }) {
  const can = useCanShare();
  const isOn = can === true;
  const [address, setAddress] = useAddress();
  const [isByLink] = useState(() => wantedIn(address) !== null);
  const { shares, data } = useShares(patNum, isOn, isByLink);
  const wanted = isOn ? wantedIn(address) : null;
  // Who comes by a link waits for the answer, or the images would be there for a moment.
  if (can === undefined && isByLink) return <Loading />;
  const people = peopleOf(data?.data.Family);
  if (wanted) {
    if (!shares) return <Loading />;
    const onClose = () => setAddress({ comparison: undefined, compare: undefined });
    return <Adjust key={JSON.stringify(wanted)} {...{ patNum, shares, people, wanted, onClose }} />;
  }
  // The images stay the very same part of the page, whatever comes above them.
  const has = shares !== undefined && shares.Comparisons.length > 0;
  return (
    <div className={has ? readyStyles.scroll : readyStyles.alone}>
      {has && (
        <Ready
          {...{ patNum, shares, people }}
          onOpen={(comparison) => setAddress({ comparison: String(comparison), document: undefined, mount: undefined })}
        />
      )}
      <div className={has ? readyStyles.rest : readyStyles.alone}>
        <SharingProvider {...{ isOn, shares }}>{children}</SharingProvider>
      </div>
    </div>
  );
}
