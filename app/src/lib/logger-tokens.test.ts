import { describe, expect, it } from 'vitest';
import { createLogger } from './logger';

describe('the logger and Google tokens', () => {
  it('removes anything shaped like a Google token or code, wherever it appears', () => {
    const lines: string[] = [];
    const logger = createLogger({ level: 'debug', write: (line) => lines.push(line) });
    logger.error('failed with ya29.a0Fake_token-value', {
      note: 'refresh 1//0gFakeRefresh_token-x',
      err: new Error('GET /api/gmail/callback?state=abc-DEF_1&code=4%2F0AfakeCode&scope=x'),
    });
    expect(lines.join()).not.toMatch(/a0Fake|0gFake|0AfakeCode|abc-DEF_1/);
    expect(lines.join()).toContain('[redacted]');
  });
});
