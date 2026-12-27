/** The last part of a web resume's address: rolish.in/r/<this>. Safe for client components. */

export const ADDRESS_MIN = 3;
export const ADDRESS_MAX = 40;
const SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Words that would pass for a page of ours, or that a link checker or a person may misread. */
const RESERVED = new Set(
  `about account accounts admin administrator api app apply assets auth billing blog candidate
  candidates careers company companies contact dashboard dev download edit employer employers example
  false grievance help hiring home hr index info jobs legal login logout mail me moderator my new
  news null official ops page pages payment payments pdf press preview pricing privacy profile public
  recruiter recruiters register report resume resumes root search security settings sign-in sign-up
  signin signup site staff status support system team teams terms test true undefined user users
  verified verify web webmaster www`
    .trim()
    .split(/\s+/),
);

/** What is wrong with an address, in a sentence, or null when it may be used. */
export function addressProblem(address: string): string | null {
  if (address.length < ADDRESS_MIN || address.length > ADDRESS_MAX) {
    return `Use ${ADDRESS_MIN} to ${ADDRESS_MAX} characters.`;
  }
  if (!SHAPE.test(address)) {
    return 'Use small letters, numbers and single hyphens, for example asha-sample.';
  }
  if (/^\d+$/.test(address)) return 'Use at least one letter.';
  if (RESERVED.has(address) || address.replace(/-/g, '').includes('rolish')) {
    return 'That address is kept for Rolish. Choose another.';
  }
  return null;
}

/** "Asha Sample" as "asha-sample". Empty when the name has no Latin letters to use. */
export function addressFromName(name: string): string {
  const address = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, ADDRESS_MAX - 5)
    .replace(/^-+|-+$/g, '');
  return addressProblem(address) === null ? address : '';
}
