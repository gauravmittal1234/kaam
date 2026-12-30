import { requirePageUser } from '@/lib/auth';
import { isNotetakerOn } from '@/modules/notetaker';
import { RecordingBar } from '@/modules/notetaker/components/record';

/** On every candidate page: a recording that is on is never out of sight. */
export async function RecordingSign() {
  if (!isNotetakerOn()) return null;
  const user = await requirePageUser('candidate');
  return <RecordingBar person={user.id} />;
}
