// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Capture, CapturePlan } from "../../../../api/captures";

/** As they wait at the start, with where each would go. */
export function waiting(): (Capture & { plan?: Pick<CapturePlan, "To" | "Why"> })[];
export function begin(): (asked: object) => { body?: unknown; bytes?: Uint8Array; type?: string } | undefined;
