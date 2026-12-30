-- Migration: 20261231_0570_name_more_cities
-- Author: rolish-build
-- Database: postgres/primary
-- Purpose: Jobs already here in the cities that Rolish knows from now on are found by city too
-- Rollback: UPDATE role_locations SET india_city = NULL WHERE india_city IN (the cities below), on versions of the app that do not know them.

UPDATE role_locations l
SET india_city = c.city, updated_at = now()
FROM (VALUES
    ('Patna', 'patna'),
    ('Bhopal', 'bhopal'),
    ('Kanpur', 'kanpur'),
    ('Nashik', 'nashik|nasik'),
    ('Rajkot', 'rajkot'),
    ('Ludhiana', 'ludhiana'),
    ('Madurai', 'madurai'),
    ('Vijayawada', 'vijayawada'),
    ('Raipur', 'raipur'),
    ('Ranchi', 'ranchi'),
    ('Guwahati', 'guwahati'),
    ('Dehradun', 'dehradun'),
    ('Varanasi', 'varanasi'),
    ('Prayagraj', 'prayagraj|allahabad'),
    ('Agra', 'agra'),
    ('Meerut', 'meerut'),
    ('Jodhpur', 'jodhpur'),
    ('Udaipur', 'udaipur'),
    ('Amritsar', 'amritsar'),
    ('Jalandhar', 'jalandhar'),
    ('Jamshedpur', 'jamshedpur'),
    ('Mangaluru', 'mangaluru|mangalore'),
    ('Hubballi', 'hubballi|hubli'),
    ('Tiruchirappalli', 'tiruchirappalli|trichy'),
    ('Kozhikode', 'kozhikode|calicut'),
    ('Aurangabad', 'aurangabad|chhatrapati sambhajinagar'),
    ('Gwalior', 'gwalior'),
    ('Jabalpur', 'jabalpur'),
    ('Siliguri', 'siliguri'),
    ('Puducherry', 'puducherry|pondicherry'),
    ('Kolhapur', 'kolhapur'),
    ('Guntur', 'guntur'),
    ('Warangal', 'warangal')
  ) AS c (city, names)
WHERE l.is_india AND l.india_city IS NULL AND l.deleted_at IS NULL
  AND lower(l.name) ~ ('\m(' || c.names || ')\M');

INSERT INTO schema_migrations (version, applied_at, applied_by)
VALUES ('20261231_0570_name_more_cities.sql', now(), 'rolish-build@localhost');
