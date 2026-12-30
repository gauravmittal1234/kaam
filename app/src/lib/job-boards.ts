interface BoardSystem {
  name: string;
  /** Where a person sees a company's board. */
  address: (token: string) => string;
  /** Read only when JOB_SOURCES names it, and only what its robots.txt allows. */
  isOptional?: boolean;
  /** Each employer has its own host, and so its own robots.txt. */
  hasOwnHosts?: boolean;
}

/**
 * The job board systems Rolish reads. To add one: a line here, a reader in
 * `src/adapters/job-feed/` with a line in `live.ts`, and its name in the two database checks
 * (`companies_board_provider_valid`, `roles_provider_valid`).
 */
export const JOB_BOARDS = {
  greenhouse: { name: 'Greenhouse', address: (token) => `https://boards.greenhouse.io/${token}` },
  lever: { name: 'Lever', address: (token) => `https://jobs.lever.co/${token}` },
  ashby: { name: 'Ashby', address: (token) => `https://jobs.ashbyhq.com/${token}` },
  // On hold, with no company on our list: its robots.txt keeps out every client but one.
  smartrecruiters: {
    name: 'SmartRecruiters',
    address: (token) => `https://careers.smartrecruiters.com/${token}`,
    isOptional: true,
  },
  /** The token is the careers site's own host. */
  successfactors: {
    name: 'SuccessFactors',
    address: (token) => `https://${token}/`,
    isOptional: true,
    hasOwnHosts: true,
  },
  /** The token is the host, an underscore and the site's number. */
  oracle: {
    name: 'Oracle Recruiting',
    address: (token) => {
      const at = token.indexOf('_');
      return `https://${token.slice(0, at)}/hcmUI/CandidateExperience/en/sites/${token.slice(at + 1)}/jobs`;
    },
    isOptional: true,
  },
  /** One employer: the token is always the site's host. */
  amazon: {
    name: 'Amazon Jobs',
    address: () => 'https://www.amazon.jobs/',
    isOptional: true,
  },
  /** One employer, as above. */
  cognizant: {
    name: 'Cognizant Careers',
    address: () => 'https://careers.cognizant.com/india-en/jobs/',
    isOptional: true,
  },
  /** The token is the employer's name there, an underscore and the number of its portal. */
  keka: {
    name: 'Keka',
    address: (token) => `https://${token.slice(0, token.indexOf('_'))}.keka.com/careers/`,
    isOptional: true,
  },
} satisfies Record<string, BoardSystem>;

export type JobBoard = keyof typeof JOB_BOARDS;
export const JOB_BOARD_IDS = Object.keys(JOB_BOARDS) as [JobBoard, ...JobBoard[]];

export const isOptionalBoard = (board: JobBoard): boolean =>
  (JOB_BOARDS[board] as BoardSystem).isOptional === true;
export const hasOwnHosts = (board: JobBoard): boolean =>
  (JOB_BOARDS[board] as BoardSystem).hasOwnHosts === true;
/** Where a person can see a company's board. */
export const boardAddress = (board: JobBoard, token: string): string =>
  JOB_BOARDS[board].address(token);
