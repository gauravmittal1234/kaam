-- The open jobs that the first page counts. Read only. Run it before each release, then build:
--
--   psql "$DATABASE_URL" -X -q -At -f site/logic/jobs.sql -o site/logic/jobs.json
--   python3 site/build.py
--
-- What it counts: jobs still open, that a company published on its own job board, in India or remote and
-- open to India. The same job posted twice counts once. Left out: jobs a person added to their own list,
-- which are private, and samples. After 21 days the page drops the figures by itself and keeps the names.
BEGIN READ ONLY;
WITH shown AS (
  SELECT c.name, r.posted_at
  FROM roles r JOIN companies c ON c.id = r.company_id
  WHERE r.closed_at IS NULL AND r.duplicate_of_role_id IS NULL
    AND r.provider IN ('greenhouse', 'lever', 'ashby')
    AND r.india_fit IN ('india', 'remote_india')
), per AS (SELECT name, count(*)::int AS jobs FROM shown GROUP BY name)
SELECT jsonb_pretty(jsonb_build_object(
  'counted', to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD'),
  'jobs', (SELECT count(*) FROM shown),
  'companies', (SELECT count(*) FROM per),
  'newThisWeek', (SELECT count(*) FROM shown WHERE posted_at > now() - interval '7 days'),
  'byCompany', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'jobs', jobs) ORDER BY jobs DESC, name), '[]') FROM per)));
COMMIT;
