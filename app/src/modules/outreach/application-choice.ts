import { companyKey } from '@/lib/company-name';
import type { TrackerStage } from './types';

/**
 * Which application an interview or an offer typed in belongs to. Pure, and the same on both
 * sides: the form chooses the likely one, the server joins one that is the same beyond doubt.
 */
export interface ApplicationChoice {
  pitchId: number;
  roleTitle: string;
  companyName: string;
  stage: TrackerStage;
}
export interface Names {
  companyName: string;
  roleTitle: string;
}

const wordsOf = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
const companyOf = (name: string) => companyKey(name) ?? wordsOf(name);

/** One application in words: the company and the role, whatever the case or the full stops. */
export const applicationKey = ({ companyName, roleTitle }: Names): string =>
  `${companyOf(companyName).replace(/ /g, '')}|${wordsOf(roleTitle)}`;

const only = <T>(list: T[]): T | null => (list.length === 1 ? (list[0] as T) : null);

/** The one application with this company and this role. Null for none, and for two alike. */
export function sameApplication<T extends Names>(choices: T[], names: Names): T | null {
  if (!names.companyName.trim() || !names.roleTitle.trim()) return null;
  const key = applicationKey(names);
  return only(choices.filter((choice) => applicationKey(choice) === key));
}

/** The same one, or else the only one at that company: to be asked about, never joined unasked. */
export function likelyApplication<T extends Names>(choices: T[], names: Names): T | null {
  const company = companyOf(names.companyName).replace(/ /g, '');
  if (!company) return null;
  return (
    sameApplication(choices, names) ??
    only(choices.filter((choice) => companyOf(choice.companyName).replace(/ /g, '') === company))
  );
}

/** Every application at a company the text names. */
export function atCompanyInText<T extends Names>(choices: T[], text: string): T[] {
  const said = ` ${wordsOf(text)} `;
  return choices.filter((choice) => {
    const company = companyOf(choice.companyName);
    return company.length > 1 && said.includes(` ${company} `);
  });
}

/** The one a pasted invite or letter is about: it names the company, and the role if need be. */
export function applicationInText<T extends Names>(choices: T[], text: string): T | null {
  const said = ` ${wordsOf(text)} `;
  const named = atCompanyInText(choices, text);
  return (
    only(named) ?? only(named.filter((choice) => said.includes(` ${wordsOf(choice.roleTitle)} `)))
  );
}

/** Before anything is typed: the only one that is one step before this, or the only one there is. */
export function nextInTurn(
  choices: ApplicationChoice[],
  kind: 'interview' | 'offer',
): ApplicationChoice | null {
  const before: TrackerStage = kind === 'offer' ? 'interview' : 'replied';
  return only(choices.filter((choice) => choice.stage === before)) ?? only(choices);
}
