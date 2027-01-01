// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageProps } from "../../../app/built";
import { Chart } from "../Chart";

export default function ChartPage({ number }: PageProps) {
  return <Chart number={number} isLarge={false} />;
}
