import { loadOwnPage, loadSettings } from './queries';

/** Whether they made it their own: a look or a part was chosen and saved, or it is on the web. */
export async function hasMadeResume(userId: number): Promise<boolean> {
  const [settings, own] = await Promise.all([loadSettings(userId), loadOwnPage(userId)]);
  return settings !== null || (own?.page.publishedAt ?? null) !== null;
}
