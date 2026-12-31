import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { checkRole } from '../role-check';
import { startFrom, type TypedRole } from '../role-draft';
import { RoleStartFields } from './RoleStartFields';

const render = (change: Partial<TypedRole>) => {
  const typed = { ...startFrom(undefined), ...change };
  const inYears = typed.payPeriod === 'year';
  const payFromKey = inYears ? 'lakhFrom' : 'rupeesFrom';
  const payToKey = inYears ? 'lakhTo' : 'rupeesTo';
  return renderToStaticMarkup(
    <RoleStartFields
      id="r"
      typed={typed}
      set={() => undefined}
      setPlace={() => undefined}
      addPlace={() => undefined}
      setCurrency={() => undefined}
      wrong={checkRole({ ...typed, payFrom: typed[payFromKey], payTo: typed[payToKey] })}
      payFromKey={payFromKey}
      payToKey={payToKey}
      part={(at) => ({ 'data-step': at })}
    >
      <p>About pay</p>
    </RoleStartFields>,
  );
};
/** The markup of each part, in order. */
const parts = (html: string) => html.split('<section').slice(1);
const names = (html: string) => [...html.matchAll(/ name="([^"]+)"/g)].map(([, name]) => name);

describe('the first parts of a new role on a phone', () => {
  it('has every field of the sentence once, under the same name', () => {
    const html = parts(render({ engagement: 'contract', payPeriod: 'month' }));
    expect(html.map(names)).toEqual([
      ['title', 'engagement', 'contractMonths'],
      ['workMode', 'location', 'experienceMinYears', 'experienceMaxYears'],
      ['payCurrencyWords', 'payCurrency', 'payPeriod', 'payFrom', 'payTo'],
    ]);
    expect(names(render({}))).not.toContain('contractMonths');
  });
  it('says what is wrong right under the field it is about', () => {
    const html = render({ yearsFrom: '9', yearsTo: '4', lakhFrom: '20', lakhTo: '10' });
    for (const [place, words] of [
      ['title', 'Give the role a title'],
      ['location', 'Say where the role is based'],
      ['yearsTo', 'The second number of years is less'],
      ['payTo', 'The second pay figure is less'],
    ]) {
      expect(html).toMatch(new RegExp(`<p id="r-${place}-error" role="alert"[^>]*>${words}`));
      expect(html).toMatch(new RegExp(`id="r-${place}"[^>]*aria-describedby="r-${place}-error`));
    }
    expect(html).not.toContain('r-yearsFrom-error');
  });
});
