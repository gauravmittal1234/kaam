import { createHash } from 'node:crypto';
import { z } from 'zod';
import { getConfig } from '@/lib/config';
import { enqueueUnique } from '@/lib/jobs/queue';
import { getLogger } from '@/lib/logger';
import { WebResearchError } from '@/ports';
import { getPorts } from '@/ports/registry';
import { makeLogo } from './logo-image';
import { iconsToTry } from './logo-pick';
import { claimLogoLook, COMPANY_LOGO_JOB, loadCompaniesDueLogo, saveLogoLook } from './logos';

/** Looks for a company's logo on its own website, and nowhere else. Loaded by the worker only. */

const LOOK_MS = 45_000;
const SWEEP_SIZE = 20;
const SWEEP_GAP_MS = 10_000;

/** The home page is no use, but the site is there: the usual places are still worth a try. */
const PAGE_ONLY = new Set(['too_large', 'not_text', 'not_found', 'rejected']);

async function findLogo(domain: string, signal: AbortSignal): Promise<Uint8Array | null> {
  const { webResearch } = getPorts();
  const home = `https://${domain}/`;
  const page = await webResearch
    .fetchIcons({ url: home, allowedDomain: domain, signal })
    .catch((error: unknown) => {
      if (error instanceof WebResearchError && PAGE_ONLY.has(error.kind)) {
        return { url: home, icons: [] };
      }
      throw error;
    });
  for (const { url, minSide } of iconsToTry(page.icons, page.url)) {
    try {
      const { bytes } = await webResearch.fetchImage({ url, allowedDomain: domain, signal });
      const made = await makeLogo(bytes, minSide);
      if ('image' in made) return made.image;
    } catch (error) {
      // This one could not be read; the next may. Out of time, none can.
      if (!(error instanceof WebResearchError) || signal.aborted) throw error;
    }
  }
  return null;
}

/** One company's look. It ends with a stored outcome, so a failed one waits 30 days too. */
export async function lookForLogo(
  payload: unknown,
  options: { now?: Date; signal?: AbortSignal } = {},
): Promise<void> {
  const { companyId } = z.object({ companyId: z.number().int().positive() }).parse(payload);
  if (getConfig().adapters.webResearch === 'off') return;
  const lookedAt = options.now ?? new Date();
  const domain = await claimLogoLook(companyId, lookedAt);
  if (!domain) return;
  const look = { companyId, lookedAt };
  const deadline = AbortSignal.timeout(LOOK_MS);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  let image: Uint8Array | null;
  try {
    image = await findLogo(domain, signal);
  } catch (error) {
    if (error instanceof WebResearchError) {
      const isRefused = error.kind === 'blocked_by_robots' || error.kind === 'not_allowed';
      await saveLogoLook(look, isRefused ? 'blocked' : 'unreachable');
      return;
    }
    getLogger().warn('companies.logo_failed', { companyId, err: error });
    await saveLogoLook(look, 'failed');
    return;
  }
  if (!image) return saveLogoLook(look, 'no_icon');
  const hash = createHash('sha256').update(image).digest('hex');
  await saveLogoLook(look, 'found', { hash, image });
}

/** Book a few looks, spread out. */
export async function sweepLogos({ now = new Date() }: { now?: Date } = {}): Promise<void> {
  if (getConfig().adapters.webResearch === 'off') return;
  const due = await loadCompaniesDueLogo(SWEEP_SIZE, now);
  for (const [index, companyId] of due.entries()) {
    const runAt = new Date(now.getTime() + index * SWEEP_GAP_MS);
    await enqueueUnique(COMPANY_LOGO_JOB, { companyId }, { runAt, maxAttempts: 3 });
  }
}
