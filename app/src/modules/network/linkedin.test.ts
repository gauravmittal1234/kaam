import { describe, expect, it } from 'vitest';
import { safeLinkedInUrl } from './linkedin';

describe('safeLinkedInUrl', () => {
  it('accepts only an https profile on linkedin.com and tidies it', () => {
    expect(safeLinkedInUrl('https://www.linkedin.com/in/asha-sample/')).toBe(
      'https://www.linkedin.com/in/asha-sample',
    );
    expect(safeLinkedInUrl(' https://LinkedIn.com/in/Asha-Sample?trk=x#frag ')).toBe(
      'https://www.linkedin.com/in/asha-sample',
    );
    expect(safeLinkedInUrl('https://in.linkedin.com/in/asha-sample')).toBe(
      'https://www.linkedin.com/in/asha-sample',
    );
  });

  it('refuses everything else', () => {
    for (const bad of [
      '',
      null,
      undefined,
      'http://www.linkedin.com/in/asha',
      'https://www.linkedin.com/',
      'https://www.linkedin.com/company/acme',
      'https://www.linkedin.com.evil.example/in/asha',
      'https://evil.example/in/asha?linkedin.com',
      'https://user:pass@www.linkedin.com/in/asha',
      'https://www.linkedin.com:8443/in/asha',
      'javascript:alert(1)',
      'https://www.linkedin.com/in/a/b',
      'https://www.linkedin.com/in/<script>',
      `https://www.linkedin.com/in/${'a'.repeat(300)}`,
    ]) {
      expect(safeLinkedInUrl(bad as string), String(bad)).toBeNull();
    }
  });
});
