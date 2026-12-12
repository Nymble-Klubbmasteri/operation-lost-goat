This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

To visit the live version: [nkm.thskth.se](nkm.thskth.se)

## Getting Started

First, run the development server:

```bash
# För att köra lokalt
npm run dev
# För att testa ifall det kommer funka i prod:
npm run build
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Database migrations

Set `MIGRATION_DATABASE_URL` to a direct PostgreSQL connection for the intended
database, using a role with schema change permissions. For hosted databases,
use TLS and the direct connection provided by the host.

### Start an empty database

Run `npm run db:migrate` to install the schema and apply any later migrations.
The baseline uses the PostgreSQL `uuid-ossp` extension for UUID defaults.

### Adopt Drizzle on the existing database

Run these commands once after confirming the connection points to the intended
database.

```bash
npm run db:baseline -- --check
npm run db:baseline
npm run db:status -- --exit-code
```

The first command checks the schema and dbmate history in a read-only
transaction. The second records `0000_baseline` in Drizzle's migration history
without replaying its SQL. Application tables and the old `schema_migrations`
history stay intact. The original permissions migration is archived at
`migrations/001_auth_permissions.sql`.

### Make a schema change

1. Edit `app/lib/db-schema.ts` and run `npm run db:generate -- --name <change>`.
2. Review and commit the SQL and metadata in `drizzle/`. CI checks the migration
   history and catches schema edits that still need a generated migration.
3. Rehearse `npm run db:migrate` on a disposable database. Keep schema changes
   compatible with the live release while the migration runs. For a rename or
   removal, ship code that works with the transition before removing the old column.

### Automate production migrations

1. Adopt the baseline on the existing production database using the procedure above.
2. Restrict the GitHub environment `production-migrations` to deployments from
   `main` and set its `MIGRATION_DATABASE_URL` secret to the direct production
   connection for the migration role.
3. After the first successful run of **Apply production database migrations**
   on `main`, select that GitHub job as a required [Vercel Deployment
   Check](https://vercel.com/docs/deployment-checks). Keep production domain
   assignment enabled. Complete this setup before merging a schema change
   that the app depends on.

Each push to `main` runs the migrations and verifies the recorded history.
Vercel can build in parallel and promotes the new release once the check passes.
Preview builds use their ordinary workflow. If a migration fails, the current
release continues serving traffic. Address the failure and rerun the GitHub job.

Keep applied SQL intact. Use a new reviewed migration to undo a schema change.

## Error monitoring

The existing EU Sentry project is
[`operation-lost-goat`](https://nymble-klubbmasteri.sentry.io/settings/projects/operation-lost-goat/keys/).
Set its Client Key (DSN) as `NEXT_PUBLIC_SENTRY_DSN` in the Vercel project's
**Production** environment. The next production deployment picks up the setting.

For local testing, add the same variable to `.env.local` and restart the
development server. The app builds and runs with the DSN unset. Set up an
issue alert for the account that will triage errors.

The integration reports browser and server errors. Reports include error types
and stack frames. Request data, user fields, and raw exception messages stay
out of reports. Tracing and Session Replay are disabled.

Optional source map uploads use `SENTRY_ORG` and `SENTRY_PROJECT` for the
organization and project slugs, and `SENTRY_AUTH_TOKEN` as a secret in Vercel.

## Code quality

Use Node.js 24 and install the locked dependencies with `npm ci`.

| Command                    | Purpose                                                                    |
| -------------------------- | -------------------------------------------------------------------------- |
| `npm run lint`             | Run Oxlint; warnings fail the check.                                       |
| `npm run lint:fix`         | Apply safe lint fixes.                                                     |
| `npm run format`           | Format supported files with Oxfmt, including Tailwind class sorting.       |
| `npm run format:check`     | Check formatting without changing files.                                   |
| `npm run typecheck`        | Run TypeScript checks without requiring a build or production credentials. |
| `npm test`                 | Run the TypeScript regression tests with local fixtures.                   |
| `npm run check`            | Run lint, formatting, type checks and tests.                               |
| `npm run test:smoke`       | Build and exercise the app with local fixtures.                            |
| `npm run test:integration` | Run the PostgreSQL suites against a disposable Docker container.           |

GitHub Actions runs one quality job for pull requests and pushes to `main`.
It uses one PostgreSQL service and one integration step. Add TypeScript test
files under `tests/` for local fixtures or `tests/integration/` for behavior
that needs PostgreSQL. Both are picked up by the existing commands.

To run the PostgreSQL suite locally, start a disposable PostgreSQL 17 container
with a port published on loopback. Set `POSTGRES_TEST_CONTAINER` to its name or
ID and `POSTGRES_TEST_DATABASE_URL` to the URL for that published port. Each
suite uses temporary schemas or databases and drops them when the suite ends.

`npm run build` runs Oxlint and the formatting check before building Next.js.
A full build still requires the application environment variables.

VS Code recommends the official Oxc extension and uses it for format-on-save.
The same checked-in configuration is used by the editor, command line and CI.

The lint configuration preserves the supported rules from the previous
`next/core-web-vitals` setup and adds native JavaScript/TypeScript correctness
checks that do not require type information. The correctness category supplies
the defaults; only framework compatibility and policy differences are listed
explicitly. Correctness rules use the category error severity, rather than
repeating warning/error overrides; warnings also fail CI. Rules of Hooks stays
explicit because it is outside that category. Custom component role props are
not treated as DOM ARIA roles.
Two optional label-association checks and the React purity/set-state-in-effect
checks remain disabled to retain the existing React 18 policy. Unused variables remain allowed,
as they were previously. React's old `no-deprecated` rule has no native Oxlint
equivalent and is omitted; `jsx-uses-react` and `jsx-uses-vars` are unnecessary
with Oxlint's JSX handling. Type checking is provided separately by TypeScript.
Generated files, build output, local environment files and credentials remain
excluded through `.gitignore` and the tools' `ignorePatterns` settings.

## **TODO MVP:**

- [x] Streck ska sparas
- [x] Rollbaserade förändringar
- [x] Skriva upp sig på event
- [x] Se vilka som är uppskrivna på event
- [x] Inte kunna signa upp sig till event som är passerade
- [x] Inte kunna signa upp sig till event som man inte får jobba
- [x] Inte kunna signa upp sig till event som är fyllda
- [x] Inte kunna ta bort sig 3 dar innan event
- [x] Faktiskt gömma admin & marskalkssaker
- [x] Inte kunna sätta lösenord kortare än 6 karaktärer
- [x] Edit profile text
- [x] Inte kunna se event som man inte ska kunna se (killing för betalpass osv)
- [x] Admin kan ta bort användare från event

## TODO:

- [x] Topplista på streck
- [x] Bilder
- [x] Likes/Dislikes
- [x] Utsida
- [x] Hur många streck streckades senaste 24 timmarna

<!-- Vercel preview build comparison. -->
