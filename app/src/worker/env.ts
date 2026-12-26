/**
 * The worker is started by hand or by a process manager, not by Next, so nothing sets
 * NODE_ENV for it. Left unset it would count as development, and a worker deployed that
 * way would skip every production check. So it must be said out loud.
 */
export function missingEnvironmentProblem(env: Record<string, string | undefined>): string | null {
  const value = env.NODE_ENV?.trim() ?? '';
  if (value !== '') return null;
  return 'The worker needs NODE_ENV to be set: production, development or test. `npm run worker` sets it to development when it is missing.';
}
