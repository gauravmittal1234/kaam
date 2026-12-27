/** The least a production process needs in its environment to start. Values are throwaway. */
export const PRODUCTION_ENV: Record<string, string> = {
  NODE_ENV: 'production',
  AUTH_SECRET: 'p'.repeat(40),
  DATABASE_URL: 'postgres://localhost/rolish_example_test',
  APP_URL: 'https://rolish.example.test',
  TRUSTED_PROXY_HOPS: '1',
  INVITED_EMAILS: 'everyone',
  NOTIFY_ADAPTER: 'webhook',
  NOTIFY_WEBHOOK_URL: 'https://relay.example.test/notices',
  NOTIFY_WEBHOOK_SECRET: 'w'.repeat(32),
};
