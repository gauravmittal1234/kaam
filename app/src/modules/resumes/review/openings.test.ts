import { describe, expect, it } from 'vitest';
import { weakOpening } from './openings';

const offered = (line: string) =>
  weakOpening(line, 'past')?.options.map((option) =>
    option.parts?.map((part) => (typeof part === 'string' ? part : '…')).join(''),
  );

describe('what is offered in place of a weak opening', () => {
  it('asks what was made with tools, when only some of the names are known', () => {
    const made = ['Built … with React and Redux', 'Improved … with React and Redux'];
    expect(offered('Worked on React and Redux')?.slice(0, 2)).toEqual(made);
    expect(offered('Worked on Vitest, Python and Celery')?.[0]).toBe(
      'Built … with Vitest, Python and Celery',
    );
  });

  it('never turns “worked on” into “led”', () => {
    expect(offered('Worked on the Diwali programme')).toEqual(['… the Diwali programme']);
    for (const line of [
      'Worked on SAP migration with the team',
      'Worked on the billing migration',
      'Worked on the sales operations',
      'Worked on testing for the app',
      'Worked on recruitment for three offices',
      'Helped with the store',
      'Involved in business development',
      'Worked on the team rota',
    ]) {
      const options = offered(line) ?? [];
      expect(options.length, line).toBeGreaterThan(0);
      for (const text of options)
        expect(text).not.toMatch(/^(?:Led|Managed|Ran|Drove|Supervised) /);
    }
    expect(offered('Helped lead the team')).toBeUndefined();
    expect(offered('Responsible for the Diwali programme')?.[0]).toBe('Led the Diwali programme');
  });
});
