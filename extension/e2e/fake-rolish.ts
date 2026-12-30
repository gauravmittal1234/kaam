/** Rolish as the runner sees it, held to the same contract. It keeps the real one's rules. */
import { createServer, type IncomingMessage } from 'node:http';
import {
  PORTAL_SITES,
  nextRequestSchema,
  nextResponseSchema,
  RUNNER_SITES,
  reportSchema,
  type NextTask,
  type Report,
  restoreReportSchema,
  type RestoreReport,
  type RunnerSite,
} from '../panel/apply/contract';

export const PORT = 3988;
export const TOKEN = 'test-token';
/** What stands for the file itself. */
const VERSION = 'a'.repeat(64);
const USUAL = 'b'.repeat(64);
const PDF = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n';

interface Line {
  task: NextTask;
  state: 'approved' | 'running' | Report['state'];
  reports: Report[];
}
export interface FakeRolish {
  lines: Line[];
  /** Portals on which one has gone through, so that Rolish may press. */
  proven: Set<RunnerSite>;
  /** Switched on in Rolish. */
  on: Set<RunnerSite>;
  /** The site said stop: off, and shown as that. */
  blocked: Set<RunnerSite>;
  /** Had enough for today. */
  full: Set<RunnerSite>;
  approve: (site: RunnerSite, url: string, more?: Partial<NextTask>) => Line;
  /** They answered in Rolish, and it is in line again. */
  answer: (line: Line, answers: NextTask['answers']) => void;
  /** They chose that the resume on their Naukri profile is replaced before each application. */
  updates: boolean;
  /** A job's resume is, or may be, on their profile: since which application. */
  profileOf: number | null;
  /** They try one update with no application. */
  isTrying: boolean;
  restores: RestoreReport[];
  /** Answer reports of this state with an error, until it is null again. */
  refuse: Report['state'] | null;
  /** Hold reports of this state until it is let go. */
  hold: { state: Report['state']; until: Promise<void> } | null;
  close: () => Promise<void>;
}

async function bodyOf(request: IncomingMessage): Promise<unknown> {
  let text = '';
  for await (const part of request) text += String(part);
  return JSON.parse(text || 'null');
}

export async function startRolish(): Promise<FakeRolish> {
  const lines: Line[] = [];
  const fake: FakeRolish = {
    lines,
    proven: new Set(PORTAL_SITES),
    on: new Set(),
    blocked: new Set(),
    full: new Set(),
    ...{ updates: false, profileOf: null, isTrying: false, restores: [] },
    refuse: null,
    hold: null,
    approve: (site, url, more = {}) => {
      const id = 700 + lines.length;
      const task: NextTask = {
        ...{ id, site, url, title: 'Senior Product Manager', company: 'Brindlecart' },
        resume: {
          name: 'Meera-Sample-Resume.pdf',
          url: `http://localhost:${PORT}/api/panel/apply/${id}/resume`,
        },
        fields: {
          fullName: 'Meera Sample',
          firstName: 'Meera',
          lastName: 'Sample',
          email: 'meera@example.com',
          phone: '+919876543210',
          city: 'Bengaluru',
          currentCompany: 'Northwind Bazaar',
          linkedin: 'https://www.linkedin.com/in/meera-sample',
          noticePeriodDays: '30',
          currentPayInr: '2450000',
          expectedPayInr: '3000000',
          totalExperience: '6 years',
          coverNote: 'I have run returns for small shops.',
        },
        answers: [
          { question: 'What is your notice period?', answer: '30 days' },
          { question: 'Are you willing to relocate?', answer: 'Yes' },
        ],
        leaseUntil: '',
        mayPress: true,
        resumed: false,
        profileResume:
          site === 'naukri' && fake.updates
            ? {
                name: 'Meera-Sample-Resume.pdf',
                url: `http://localhost:${PORT}/api/panel/apply/${id}/profile-resume`,
                version: VERSION,
              }
            : null,
        ...more,
      };
      const line: Line = { task, state: 'approved', reports: [] };
      lines.push(line);
      return line;
    },
    answer: (line, answers) => {
      line.task.answers.push(...answers);
      line.task.resumed = line.reports.some(({ state }) => state === 'submitting');
      line.state = 'approved';
      if (line.task.resumed) line.task.profileResume = null;
    },
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };

  const mayPress = (site: RunnerSite) =>
    !(PORTAL_SITES as readonly string[]).includes(site) ||
    (['naukri', 'linkedin'].includes(site) && fake.proven.has(site));
  let isRestoring = false;
  /** Their usual one goes back when no application on Naukri waits or is half way. */
  const isDue = () =>
    !isRestoring &&
    fake.restores.at(-1)?.state !== 'not_restored' &&
    (fake.isTrying ||
      (fake.profileOf !== null &&
        !lines.some(
          ({ task, state }) =>
            task.site === 'naukri' &&
            ['approved', 'running', 'submitting', 'needs_you', 'unconfirmed'].includes(state),
        )));
  const server = createServer((request, response) => {
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };
    const refuse = (status: number, code: string) =>
      send(status, { error: { code, message: 'No.' } });
    void (async () => {
      const path = request.url ?? '';
      if (request.headers.authorization !== `Bearer ${TOKEN}`) return refuse(401, 'unauthorised');
      if (path === '/api/panel/apply/next') {
        const { sites } = nextRequestSchema.parse(await bodyOf(request));
        const isBusy = lines.some(({ state }) => state === 'running' || state === 'submitting');
        // Others of a site wait while one there waits for a sign-in, or to be sent by hand.
        const waits = new Set(
          lines.flatMap(({ state, task, reports }) => {
            const last = reports.at(-1);
            const isWaiting =
              state === 'needs_you' &&
              last?.state === 'needs_you' &&
              ['sign_in', 'send'].includes(last.reason);
            return isWaiting ? [task.site] : [];
          }),
        );
        const line = isBusy
          ? undefined
          : lines.find(
              ({ state, task }) =>
                state === 'approved' &&
                sites.includes(task.site) &&
                fake.on.has(task.site) &&
                !fake.full.has(task.site) &&
                !waits.has(task.site),
            );
        if (!isBusy && sites.includes('naukri') && isDue()) {
          isRestoring = true;
          return send(
            200,
            nextResponseSchema.parse({
              task: null,
              restore: {
                ...{ site: 'naukri', purpose: fake.isTrying ? 'try' : 'usual' },
                resume: {
                  name: fake.isTrying ? 'Meera-Sample-Resume.pdf' : 'Meera_CV_2024.pdf',
                  url: `http://localhost:${PORT}/api/panel/apply/restore/resume`,
                  version: USUAL,
                },
                leaseUntil: new Date(Date.now() + 10 * 60_000).toISOString(),
              },
            }),
          );
        }
        if (!line) return send(200, { task: null, restore: null });
        line.state = 'running';
        line.task.mayPress = mayPress(line.task.site);
        line.task.leaseUntil = new Date(Date.now() + 10 * 60_000).toISOString();
        return send(200, nextResponseSchema.parse({ task: line.task, restore: null }));
      }
      if (path === '/api/panel/apply/list') {
        const job = ({ task }: Line) => ({
          ...{ id: task.id, site: task.site, title: task.title, company: task.company },
        });
        return send(200, {
          waiting: lines.filter(({ state }) => state === 'approved').map(job),
          needsYou: lines.flatMap((line) => {
            const last = line.reports.at(-1);
            return line.state === 'needs_you' && last?.state === 'needs_you'
              ? [{ ...job(line), reason: last.reason, questions: last.questions ?? [] }]
              : [];
          }),
          sites: RUNNER_SITES.map((site) => ({
            ...{ site, isOn: fake.on.has(site), perDay: 15, usedToday: 0 },
            mayPress: mayPress(site),
            updatesResume: site === 'naukri' && fake.updates,
            stopped: fake.blocked.has(site)
              ? 'blocked'
              : !fake.on.has(site)
                ? 'off'
                : fake.full.has(site)
                  ? 'limit'
                  : null,
          })),
          restore:
            fake.profileOf === null && !fake.isTrying
              ? null
              : {
                  ...{ site: 'naukri', purpose: fake.isTrying ? 'try' : 'usual' },
                  state: isRestoring
                    ? 'running'
                    : fake.restores.at(-1)?.state === 'not_restored'
                      ? 'failed'
                      : isDue()
                        ? 'due'
                        : 'held',
                },
        });
      }
      if (path === '/api/panel/apply/restore/resume') {
        response.writeHead(200, { 'content-type': 'application/pdf' });
        return response.end(`${PDF}usual`);
      }
      if (path === '/api/panel/apply/restore/report') {
        const report = restoreReportSchema.parse(await bodyOf(request));
        if (!isRestoring) return refuse(409, 'conflict');
        isRestoring = false;
        fake.restores.push(report);
        if (report.state === 'restored') {
          // One that they try stays until they have looked.
          fake.profileOf = null;
          fake.isTrying = false;
        }
        return send(200, { done: true });
      }
      const [, id, what] =
        /^\/api\/panel\/apply\/(\d+)\/(report|resume|profile-resume)$/.exec(path) ?? [];
      const line = lines.find(({ task }) => task.id === Number(id));
      if (!line) return refuse(404, 'not_found');
      if (what !== 'report') {
        response.writeHead(200, { 'content-type': 'application/pdf' });
        return response.end(what === 'resume' ? PDF : `${PDF}for this job`);
      }
      const report = reportSchema.parse(await bodyOf(request));
      if (fake.hold?.state === report.state) await fake.hold.until;
      if (fake.refuse === report.state) return refuse(500, 'server_error');
      const isOurs = line.state === 'running' || line.state === 'submitting';
      const isLeft = line.state === 'unconfirmed' || line.state === 'needs_you';
      if (!isOurs && !(isLeft && ['applied', 'sent_by_person'].includes(report.state))) {
        return refuse(409, 'conflict');
      }
      // The site whose form it is counts, not the portal that led to it.
      const on = ('appliedOn' in report ? report.appliedOn : undefined) ?? line.task.site;
      if (report.state === 'submitting' && !(mayPress(on) && fake.on.has(on))) {
        return refuse(409, 'conflict');
      }
      const { profileResume } = line.task;
      if (report.state === 'updating_resume' || report.state === 'resume_ready') {
        const isOf = fake.profileOf === line.task.id;
        if (!profileResume || (report.state === 'resume_ready' && !isOf)) {
          return refuse(409, 'conflict');
        }
        fake.profileOf = line.task.id;
        line.reports.push(report);
        return send(200, { done: true });
      }
      const isPressing =
        report.state === 'submitting' || (report.state === 'needs_you' && report.reason === 'send');
      if (profileResume && on === 'naukri' && isPressing) {
        if (!line.reports.some(({ state }) => state === 'resume_ready')) {
          return refuse(409, 'conflict');
        }
      }
      line.reports.push(report);
      if (report.state === 'applied') fake.proven.add(on);
      if (report.state === 'needs_you' && report.reason === 'blocked') {
        fake.on.delete(on);
        fake.blocked.add(on);
      }
      // After "submitting" only the site's own word, or its open question, makes it anything but this.
      const isKnown =
        report.state === 'applied' ||
        report.state === 'sent_by_person' ||
        (report.state === 'needs_you' &&
          !['changed_page', 'send', 'by_hand', 'resume_not_updated'].includes(report.reason)) ||
        (report.state === 'stopped' && !line.task.resumed);
      const wasPressed = line.state === 'submitting' || line.task.resumed;
      line.state =
        report.state === 'sent_by_person'
          ? 'applied'
          : wasPressed && !isKnown
            ? 'unconfirmed'
            : report.state;
      return send(200, { done: true });
    })().catch(() => refuse(400, 'invalid'));
  });
  await new Promise<void>((done) => server.listen(PORT, '127.0.0.1', done));
  return fake;
}
