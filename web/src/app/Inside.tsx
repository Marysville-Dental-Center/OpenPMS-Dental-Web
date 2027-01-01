// SPDX-License-Identifier: AGPL-3.0-or-later
// A part of another module within a page: the tasks of an appointment on the appointment's page. Modules don't import each other, so the page
// names the part and says which record.
import { CatchBoundary } from "@tanstack/react-router";
import { type ComponentType, Suspense } from "react";
import { Loading } from "../ui/States";
import { insideParts } from "./built";
import { Wrong } from "./Wrong";

/**
 * What each part needs to know. A module adds its own beside the part:
 *
 *     declare module "../../../app/Inside" { interface InsideInputs { "recalls": { PatNum: number } } }
 */
export interface InsideInputs {
  /** The tasks about one appointment. */
  "appointment-tasks": { AptNum: number };
}

/** `<Inside id="appointment-tasks" AptNum={4711} />`. Heading and card are the page's. One that isn't built yet is not there. */
export function Inside<Id extends keyof InsideInputs>({ id, ...inputs }: { id: Id } & InsideInputs[Id]) {
  const Part = insideParts.get(id) as ComponentType<object> | undefined;
  if (!Part) return null;
  return (
    <CatchBoundary getResetKey={() => `${id} ${JSON.stringify(inputs)}`} errorComponent={Wrong}>
      <Suspense fallback={<Loading />}>
        <Part {...inputs} />
      </Suspense>
    </CatchBoundary>
  );
}
