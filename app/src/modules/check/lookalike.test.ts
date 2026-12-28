import { domainToASCII } from 'node:url';
import { expect, it } from 'vitest';
import { likeness } from './lookalike';

it.each([
  ['tidewater.net', 'ending'],
  ['mail.tidewater.co.in', 'ending'],
  ['tidewater-careers.com', 'words'],
  ['tidewaterhr.com', 'words'],
  ['careers-tidewater.in', 'words'],
  ['tidewaterjobsindia.com', 'words'],
  ['tidewater-xyz.com', 'words'],
  ['tidewatr.com', 'letters'],
  ['tidewaetr.com', 'letters'],
  ['t1dewater.com', 'letters'],
  [domainToASCII('tіdewater.com'), 'letters'],
  ['tidewater.com.apply-now.net', 'inside'],
])('%s could pass for tidewater.com', (host, like) =>
  expect(likeness(host, 'tidewater.com')).toBe(like),
);

it.each(['tidewater.com', 'jobs.tidewater.com', 'waterside.com', 'tide.com', 'careers.com'])(
  '%s could not',
  (host) => expect(likeness(host, 'tidewater.com')).toBeNull(),
);

it('leaves short names alone', () => {
  expect(likeness('box-careers.com', 'box.com')).toBeNull();
  expect(likeness('oktb.com', 'okta.com')).toBeNull();
});
