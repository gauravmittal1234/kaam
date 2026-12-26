/**
 * Next.js calls `register` once when the server starts, before it takes requests.
 * The configuration check lives in `@/lib/startup`; it is loaded only in the Node
 * runtime because it reads files and builds the adapters.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { checkStartup } = await import('@/lib/startup');
  checkStartup();
}
