import type { RoleGroup } from './constants';

/**
 * Sorting a position title into one of a few fixed groups, by keyword. Works with no AI.
 * The first rule that fits wins, so "VP Engineering" is leadership and "Technical
 * Recruiter" is recruiting. Anything the rules do not know is "other".
 */
const RULES: [RoleGroup, RegExp][] = [
  [
    'leadership',
    /\b(co-?founder|founder|ceo|cto|coo|cfo|cmo|cpo|chief|president|vp|svp|evp|vice president|head of|director|managing partner|owner)\b/,
  ],
  [
    'recruiting',
    /\b(recruit\w*|talent|hr|hrbp|human resources|people (ops|operations|partner|team)|hiring|sourcer|staffing)\b/,
  ],
  ['design', /\b(design\w*|ux|ui|user research\w*|ux research\w*|illustrator)\b/],
  ['product', /\b(product|program manager|pm)\b/],
  [
    'engineering',
    /\b(engineer\w*|developer|sde|sdet|software|devops|sre|programmer|architect|data scientist|machine learning|ml|qa|tech lead|full[- ]?stack|backend|frontend)\b/,
  ],
  [
    'sales_marketing',
    /\b(sales|marketing|marketer|growth|account (executive|manager)|business development|bd|brand|partnerships|customer success|seo|content)\b/,
  ],
];

export function roleGroupFor(position: string | null): RoleGroup {
  const text = (position ?? '').toLowerCase();
  if (!text.trim()) return 'other';
  for (const [group, pattern] of RULES) if (pattern.test(text)) return group;
  return 'other';
}
