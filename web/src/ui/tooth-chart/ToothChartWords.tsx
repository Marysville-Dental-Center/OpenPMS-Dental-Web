// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ChartContent } from "./content";
import { chartWords, otherWords } from "./words";

/** The list that says in words what the chart shows. It stands beside the chart, and in its place where nothing can be drawn. */
export function ToothChartWords({ content }: { readonly content: ChartContent }) {
  const teeth = chartWords(content);
  const others = otherWords(content);
  if (teeth.length === 0 && others.length === 0) return <p>All permanent teeth, nothing marked.</p>;
  return (
    <ul>
      {teeth.map(({ tooth, name, says }) => (
        <li key={tooth}>
          {name}: {says.join("; ")}
        </li>
      ))}
      {others.length > 0 && <li>{others.join("; ")}</li>}
    </ul>
  );
}
