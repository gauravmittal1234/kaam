/**
 * Sample companies and roles are for looking at the product, and never public. One rule, asked
 * of the database wherever these pages take a company or a role from, so that none can reach a
 * page, a count, the report, the sitemap or a picture:
 * a company or a role whose name says so, or one at an address that by standard belongs to
 * nobody (RFC 2606 and 6761: example.com, .example, .test, .invalid, .localhost).
 */
const NOBODYS = String.raw`'(^|[.@/])(example\.(com|net|org|in)|[^/@:?#]*\.(example|test|invalid|localhost)|localhost)([:/?#]|$)'`;
const SAYS_SO = String.raw`'\mfictional\M'`;

/** For a query with companies under the name `c`. */
export const isRealCompanySql = (c: string): string =>
  `(${c}.name !~* ${SAYS_SO} AND coalesce(${c}.website_domain, '') !~* ${NOBODYS}
    AND coalesce(${c}.email_domain, '') !~* ${NOBODYS})`;

/** For a query with roles under the name `r` and their companies under `c`. */
export const isRealRoleSql = (r: string, c: string): string =>
  `(${isRealCompanySql(c)} AND ${r}.title !~* ${SAYS_SO}
    AND substring(coalesce(${r}.apply_url, '') from '^[a-z]+://[^/?#]*') !~* ${NOBODYS})`;
