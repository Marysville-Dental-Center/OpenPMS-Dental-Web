// SPDX-License-Identifier: AGPL-3.0-or-later
// What a graph shows, in a line below its name.
import type { Graph } from "./settings";

const byWords = { years: "by year", months: "by month", weeks: "by week", days: "by day" } as const;
const join = (words: readonly (string | false)[]) => words.filter(Boolean).join(", ");
const large = (text: string) => text.slice(0, 1).toUpperCase() + text.slice(1);

export function aboutGraph(graph: Graph, adjType: (number: number) => string): string {
  const { type, sources, broken, code, split, breakdown, by } = graph;
  if (type === "AccountsReceivableGraph")
    return by === "years" ? "At the end of each year" : "At the end of each month";
  const what =
    type === "ProductionGraph"
      ? join([
          sources.procedures && "completed procedures",
          sources.adjustments && "adjustments",
          sources.writeOffs && "write-offs",
        ]) || "nothing chosen"
      : type === "IncomeGraph"
        ? join([sources.patients && "patient payments", sources.insurance && "insurance payments"]) || "nothing chosen"
        : type === "NewPatientsGraph"
          ? "first completed procedure"
          : broken === "appointments"
            ? "broken appointments on the schedule"
            : broken === "procedures"
              ? { missed: "code for missed", canceled: "code for canceled", both: "codes for missed and canceled" }[
                  code
                ]
              : `adjustments: ${adjType(graph.adjType) || "no type chosen"}`;
  return large([what, breakdown !== "none" && `by ${split}`, byWords[by]].filter(Boolean).join(", "));
}
