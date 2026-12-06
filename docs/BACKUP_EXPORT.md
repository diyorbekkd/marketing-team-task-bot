# Manual team-data export

The Head can open **Profile → Zaxira nusxa** and either send two files to their
private task-bot chat or download them from a regular web browser:

- **JSON** contains every row of the 25 durable task-system tables through
  `20261206080819_browser_action_notification_intents`: users, tasks, events, requests,
  revisions, recurring definitions, posting checklists, comments, notification
  records and preferences, workflows, personal plans, checkpoints, video briefs,
  task templates, browser task request records, and pending action notification
  intents. It preserves IDs, timestamps,
  and relationships. The file has a row count for each table and a SHA-256 digest
  of its `tables` object. Private AI conversations and temporary web login
  challenges are excluded. The older Production export format covers only its
  first twelve tables; keep that pre-release file as a separate recovery point.
- **CSV** is a task-only, UTF-8 Excel view with creator and assignee names.
  Potential spreadsheet formulas in text fields are escaped. It is for review,
  not for restoring the complete system.

The server revalidates the signed-in user on every request and permits exports
only for the active Head. The database service key remains server-side. Every
table is read in 500-row pages with exact counts, so the Supabase 1,000-row
response ceiling cannot silently truncate the file. Any failed table read or
count change aborts the export; no partial file is offered. Download responses
are private and non-cacheable. Bot delivery sends both documents as one media
group to the signed-in Head's own Telegram account, never to a group.

**Use before a production release:** pause team edits and bot/cron writers,
then export the JSON file and keep it somewhere outside Telegram and the app.
Check the listed row counts against the database and keep the downloaded file
private. The export has no database-wide transaction: if writes continue during
the twelve table reads, the file may contain rows from slightly different
moments. The app's schema/functions are defined by versioned migrations, not
included in this data export. Supabase Auth, Storage objects, and unrelated
schemas are also outside its scope. It is a data recovery aid, not a substitute
for a platform backup or point-in-time recovery.

When a production migration adds an application table, classify it in
`BACKUP_TABLES` or `BACKUP_EXCLUDED_TABLES` in `src/server/backup/export.ts` and
update the archive schema version in the same release.
`tests/backup-schema-coverage.test.ts` fails if a migration adds a public table
without classification. Do not add an in-app import
action; recovery should be reviewed against the exact schema and backup before
writing to Production.
