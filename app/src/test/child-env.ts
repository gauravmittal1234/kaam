/**
 * The environment for a program that a test starts: only what is listed. Nothing leaks in
 * from the test run, and the program reads no settings file.
 */
export function childEnv(env: Record<string, string>): Record<string, string | undefined> {
  return { PATH: process.env.PATH, HOME: process.env.HOME, ENV_FILES: 'off', ...env };
}
