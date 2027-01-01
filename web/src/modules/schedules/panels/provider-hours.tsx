// SPDX-License-Identifier: AGPL-3.0-or-later
// The hours, notes and the holiday of one day, from anywhere: the appointment book opens it beside itself.
import { useRouter } from "@tanstack/react-router";
import type { PanelProps } from "../../../app/panels";
import type { Day } from "../../../ui/dates";
import { DayPanel } from "../DayPanel";

declare module "../../../app/panels" {
  interface PanelInputs {
    /** Who works on a day, to read or to change. Without a clinic it is that of the whole practice. */
    "provider-hours": { day: Day; ClinicNum?: number };
  }
}

export default function ProviderHours({ inputs: { day, ClinicNum = 0 }, onClose }: PanelProps<"provider-hours">) {
  const router = useRouter();
  const toSchedules = (date: Day, clinic: number) => {
    onClose();
    router.history.push(`/appointments/schedules?date=${date}${clinic ? `&clinic=${clinic}` : ""}`);
  };
  return <DayPanel day={day} ClinicNum={ClinicNum} onSchedules={toSchedules} onClose={onClose} />;
}
