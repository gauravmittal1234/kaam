import type { z } from 'zod';
import {
  errorResponseSchema,
  messageResponseSchema,
  pairResponseSchema,
  PATHS,
  personResponseSchema,
  revokeResponseSchema,
  type ErrorCode,
  type MessageRequest,
  type PairResponse,
  type PersonResponse,
  type SaveRequest,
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

  pair(code: string, deviceLabel: string): Promise<PairResponse> {
    return this.post(PATHS.pair, { code, deviceLabel }, pairResponseSchema, false);
  }
  async revoke(): Promise<void> {
    await this.post(PATHS.revoke, {}, revokeResponseSchema);
  }
  person(profileUrl: string): Promise<PersonResponse> {
    return this.post(PATHS.person, { profileUrl }, personResponseSchema);
  }
  save(request: SaveRequest): Promise<PersonResponse> {
    return this.post(PATHS.save, request, personResponseSchema);
  }
  async message(request: MessageRequest): Promise<string> {
    return (await this.post(PATHS.message, request, messageResponseSchema)).text;
  }

  private async post<T>(
    path: string,
    body: unknown,
    schema: z.ZodType<T>,
    needsToken = true,
  ): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (needsToken) {
      const token = await this.getToken();
      if (!token) throw new PanelApiError('unauthorised', 'Connect this browser to Rolish first.');
      headers.Authorization = `Bearer ${token}`;
    }
    let response: Response;
    try {
      response = await this.fetchFn(`${this.origin}${path}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new PanelApiError('network', 'Rolish cannot be reached. Check your connection.');
    }
    const data: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const refusal = errorResponseSchema.safeParse(data);
      if (refusal.success) {
        throw new PanelApiError(refusal.data.error.code, refusal.data.error.message);
      }
    }
    const parsed = schema.safeParse(data);
    if (!response.ok || !parsed.success) {
      throw new PanelApiError('bad_response', 'Rolish did not answer properly. Try again.');
    }
    return parsed.data;
  }
}
