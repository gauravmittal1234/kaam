/**
 * The job board systems Rolish reads. To add one: a line here, a reader in
 * `src/adapters/job-feed/` with a line in `live.ts`, and its name in the two database checks
 * (`companies_board_provider_valid`, `roles_provider_valid`).
 */
export const JOB_BOARDS = {
  greenhouse: { name: 'Greenhouse', home: 'https://boards.greenhouse.io/' },
  lever: { name: 'Lever', home: 'https://jobs.lever.co/' },
  ashby: { name: 'Ashby', home: 'https://jobs.ashbyhq.com/' },
  smartrecruiters: { name: 'SmartRecruiters', home: 'https://careers.smartrecruiters.com/' },
} as const;

export type JobBoard = keyof typeof JOB_BOARDS;
export const JOB_BOARD_IDS = Object.keys(JOB_BOARDS) as [JobBoard, ...JobBoard[]];

export const isJobBoard = (provider: string): provider is JobBoard =>
  Object.hasOwn(JOB_BOARDS, provider);
/** Where a person can see a company's board. */
export const boardAddress = (board: JobBoard, token: string): string =>
  `${JOB_BOARDS[board].home}${token}`;
