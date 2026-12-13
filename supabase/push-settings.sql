-- Run this AFTER migration-005-push.sql, and again any time you change your site address or secret.
-- 1) Replace YOUR-SITE.pages.dev with your real address (keep the /api/push at the end).
-- 2) Replace the secret with the SAME PUSH_SECRET you put in Cloudflare.
insert into private.push_config (key, value) values
  ('url',    'https://YOUR-SITE.pages.dev/api/push'),
  ('secret', 'PASTE-YOUR-PUSH_SECRET-HERE')
on conflict (key) do update set value = excluded.value;
