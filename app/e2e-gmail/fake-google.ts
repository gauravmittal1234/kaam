import { FakeGoogle } from '../src/test/fake-google';

/** Run the stand-in for Google on its own, for the browser tests. This machine only. */
const google = new FakeGoogle({
  redirectUri: `${process.env.APP_URL}/api/gmail/callback`,
  port: Number(process.env.FAKE_GOOGLE_PORT),
});
void google.start().then(() => process.stdout.write('fake-google.started\n'));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void google.stop().then(() => process.exit(0)));
}
