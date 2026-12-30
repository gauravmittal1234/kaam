import type { z } from 'zod';
import {
  answersResponseSchema,
  doneSchema,
  errorResponseSchema,
  jobViewSchema,
  messageResponseSchema,
  pairResponseSchema,
  PATHS,
  payResponseSchema,
  personResponseSchema,
  revokeResponseSchema,
  todayResponseSchema,
  type ErrorCode,
  type JobDraft,
  type JobView,
  type MessageRequest,
  type PersonDraft,
  type SavePersonRequest,
} from './contract';

export class PanelApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'network' | 'bad_response',
    message: string,
  ) {
    super(message);
    this.name = 'PanelApiError';
  }
}

/** The only code in the panel that makes network requests, all of them to Rolish. */
export class PanelApi {
  constructor(
    private readonly origin: string,
    private readonly getToken: () => Promise<string | null>,
    private readonly fetchFn: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  pair = (code: string, deviceLabel: string) =>
    this.post(PATHS.pair, { code, deviceLabel }, pairResponseSchema, false);
  revoke = () => this.post(PATHS.revoke, {}, revokeResponseSchema);
  today = () => this.post(PATHS.today, {}, todayResponseSchema);

  look = (job: JobDraft) => this.job(PATHS.look, { job });
  open = (roleId: number) => this.job(PATHS.open, { roleId });
  saveJob = (job: JobDraft, poster: PersonDraft | null) => this.job(PATHS.saveJob, { job, poster });
  setState = (roleId: number, state: 'saved' | 'dismissed' | 'new') =>
    this.job(PATHS.state, { roleId, state });
  setApplied = (roleId: number, on: string | null, site: string) =>
    this.job(PATHS.applied, { roleId, on, site });
  putPerson = (roleId: number, person: PersonDraft) =>
    this.job(PATHS.putPerson, { roleId, person });
  closePerson = (personId: number, how: 'done' | 'removed') =>
    this.post(PATHS.closePerson, { personId, how }, doneSchema);

  person = (profileUrl: string, company: string) =>
    this.post(PATHS.person, { profileUrl, company }, personResponseSchema);
  savePerson = (request: SavePersonRequest) =>
    this.post(PATHS.savePerson, request, personResponseSchema);
  message = (request: MessageRequest) => this.post(PATHS.message, request, messageResponseSchema);

  answers = (roleId: number | null) => this.post(PATHS.answers, { roleId }, answersResponseSchema);
  pay = () => this.post(PATHS.pay, {}, payResponseSchema);
  /** The resume as a file, with the name it is to be kept under. */
  async resume(): Promise<{ file: Blob; name: string }> {
    const response = await this.send(PATHS.resume, {}, true);
    if (!response.ok) throw await this.refusal(response);
    const said = response.headers.get('content-disposition') ?? '';
    const [, encoded] = /filename\*=UTF-8''([^;]+)/i.exec(said) ?? [];
    const [, plain] = /filename="([^"]+)"/i.exec(said) ?? [];
    let name = plain ?? 'Resume.pdf';
    try {
      if (encoded) name = decodeURIComponent(encoded);
    } catch {
      // The plain name does.
    }
    return { file: await response.blob(), name };
  }

  private job(path: string, body: unknown): Promise<JobView> {
    return this.post(path, body, jobViewSchema);
  }

  /** Without a body it is a GET. */
  protected async send(path: string, body: unknown, needsToken: boolean): Promise<Response> {
    const headers: Record<string, string> = body ? { 'Content-Type': 'application/json' } : {};
    if (needsToken) {
      const token = await this.getToken();
      if (!token) throw new PanelApiError('unauthorised', 'Connect this browser to Rolish first.');
      headers.Authorization = `Bearer ${token}`;
    }
    try {
      return await this.fetchFn(`${this.origin}${path}`, {
        method: body ? 'POST' : 'GET',
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new PanelApiError('network', 'Rolish cannot be reached. Check your connection.');
    }
  }

  protected async refusal(response: Response): Promise<PanelApiError> {
    const refusal = errorResponseSchema.safeParse(await response.json().catch(() => undefined));
    return refusal.success
      ? new PanelApiError(refusal.data.error.code, refusal.data.error.message)
      : new PanelApiError('bad_response', 'Rolish did not answer properly. Try again.');
  }

  protected async post<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    needsToken = true,
  ): Promise<T> {
    const response = await this.send(path, body, needsToken);
    if (!response.ok) throw await this.refusal(response);
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) {
      throw new PanelApiError('bad_response', 'Rolish did not answer properly. Try again.');
    }
    return parsed.data;
  }
}
