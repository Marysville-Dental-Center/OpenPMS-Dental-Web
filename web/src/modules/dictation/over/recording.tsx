// SPDX-License-Identifier: AGPL-3.0-or-later
// The red line over every page while the microphone is on.
import { RecordingSign, useRecording } from "../../../app/dictation/Sign";
import { useDictationSettings } from "../../../app/dictation/settings";
import { usePatient } from "../../../app/patient";

export default function OverRecording() {
  const { phase } = useRecording();
  return phase === "off" ? null : <Sign />;
}
function Sign() {
  const { PatNum } = usePatient();
  const { settings } = useDictationSettings();
  return <RecordingSign PatNum={PatNum} otherPatientSeconds={settings?.visits.otherPatientSeconds ?? 60} />;
}
