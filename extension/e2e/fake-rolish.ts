/** Rolish as the runner sees it, held to the same contract. It keeps the real one's rules. */
import { createServer, type IncomingMessage } from 'node:http';
import {
  nextRequestSchema,
  nextResponseSchema,
  reportSchema,
  type NextTask,
  type Report,
  type RunnerSite,
} from '../panel/apply/contract';

export const PORT = 3988;
export const TOKEN = 'test-token';
const PDF = '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n';

interface Line {
  task: NextTask;
  state: 'approved' | 'running' | Report['state'];
  reports: Report[];
}
export interface FakeRolish {
  lines: Line[];
  approve: (site: RunnerSite, url: string, more?: Partial<NextTask>) => Line;
  /** They answered in Rolish, and it is in line again. */
  answer: (line: Line, answers: NextTask['answers']) => void;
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
        },
        answers: [
          { question: 'What is your notice period?', answer: '30 days' },
          { question: 'Are you willing to relocate?', answer: 'Yes' },
        ],
        leaseUntil: '',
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
    },
    close: () =>
      new Promise((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };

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
        const line = isBusy
          ? undefined
          : lines.find(({ state, task }) => state === 'approved' && sites.includes(task.site));
        if (!line) return send(200, { task: null });
        line.state = 'running';
        line.task.leaseUntil = new Date(Date.now() + 10 * 60_000).toISOString();
        return send(200, nextResponseSchema.parse({ task: line.task }));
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
        });
      }
      const [, id, what] = /^\/api\/panel\/apply\/(\d+)\/(report|resume)$/.exec(path) ?? [];
      const line = lines.find(({ task }) => task.id === Number(id));
      if (!line) return refuse(404, 'not_found');
      if (what === 'resume') {
        response.writeHead(200, { 'content-type': 'application/pdf' });
        return response.end(PDF);
      }
      const report = reportSchema.parse(await bodyOf(request));
      if (fake.hold?.state === report.state) await fake.hold.until;
      if (fake.refuse === report.state) return refuse(500, 'server_error');
      const isOurs = line.state === 'running' || line.state === 'submitting';
      if (!isOurs && !(line.state === 'unconfirmed' && report.state === 'applied')) {
        return refuse(409, 'conflict');
      }
      line.reports.push(report);
      // After "submitting" only the site's own word, or its open question, makes it anything but this.
      const isKnown =
        report.state === 'applied' ||
        (report.state === 'needs_you' && report.reason === 'question');
      const wasPressed = line.state === 'submitting' || line.task.resumed;
      line.state = wasPressed && !isKnown ? 'unconfirmed' : report.state;
      return send(200, { done: true });
    })().catch(() => refuse(400, 'invalid'));
  });
  await new Promise<void>((done) => server.listen(PORT, '127.0.0.1', done));
  return fake;
}
