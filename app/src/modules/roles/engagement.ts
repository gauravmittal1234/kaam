import { MAX_CONTRACT_MONTHS, type Engagement } from '@/lib/engagement';

/**
 * Whether a posting is full time, a contract or a one-off project: only when it says so.
 * Read from the board's own employment type, or from a part of the title set apart for it
 * ("Designer (Contract)", "Editor - 6 month contract"). A "Contract Manager" is not one,
 * and the description is never searched, so nothing here is a guess.
 */

export interface StatedEngagement {
  engagement: Engagement | null;
  contractMonths: number | null;
}

const TITLE_PARTS = /[()[\],|:]|\s[-–—]\s/;
const MONTHS = String.raw`(\d{1,2})[\s-]*months?`;
const CONTRACT = new RegExp(
  String.raw`^(?:${MONTHS}[\s-]+)?(?:contract(?:ual)?|freelance|fixed[\s-]term(?:\s+contract)?)(?:\s+(?:role|position|basis))?(?:\s+(?:for\s+)?${MONTHS})?$`,
  'i',
);
const PROJECT = /^(?:one[\s-]off(?:\s+project)?|project[\s-]based|project basis)$/i;

const sensible = (months: number | null | undefined): number | null =>
  months && months >= 1 && months <= MAX_CONTRACT_MONTHS ? months : null;

export function detectEngagement(role: {
  title: string;
  employmentType: string | null;
  /** Stated by the hiring user who posted the role on Rolish; it settles the question. */
  engagement?: Engagement;
  contractMonths?: number | null;
}): StatedEngagement {
  if (role.engagement) {
    return {
      engagement: role.engagement,
      contractMonths: role.engagement === 'contract' ? sensible(role.contractMonths) : null,
    };
  }
  for (const part of role.title.split(TITLE_PARTS).map((text) => text.trim())) {
    const contract = CONTRACT.exec(part);
    if (contract) {
      return {
        engagement: 'contract',
        contractMonths: sensible(Number(contract[1] ?? contract[2] ?? 0)),
      };
    }
    if (PROJECT.test(part)) return { engagement: 'project', contractMonths: null };
  }
  const engagement =
    role.employmentType === 'Contract'
      ? 'contract'
      : role.employmentType === 'Full-time'
        ? 'full_time'
        : null;
  return { engagement, contractMonths: null };
}
