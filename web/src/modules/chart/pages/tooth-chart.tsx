// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageProps } from "../../../app/built";
import { Chart } from "../Chart";

/** The tooth chart alone and large, also for a window of its own. */
export default function ToothChartPage({ number }: PageProps) {
  return <Chart number={number} isLarge />;
}
