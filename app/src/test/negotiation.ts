import { getApplication } from '@/modules/hiring';
import type { ApplicationWorld } from './applications';

/** What the hiring team can read in the thread of the application, oldest first. */
export async function getThreadForTeam(world: ApplicationWorld): Promise<string[]> {
  const application = await getApplication(world.priya.actor, world.applicationId);
  if (!application) throw new Error('No such application.');
  return application.messages.map((message) => message.body);
}
