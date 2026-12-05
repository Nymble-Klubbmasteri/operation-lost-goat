This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

To visit the live version: [nkm.thskth.se](nkm.thskth.se)

## Getting Started

Use Node.js 24 and the pnpm version pinned in `package.json`. With Corepack:

```bash
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Database migrations

Set `MIGRATION_DATABASE_URL` to a direct, unpooled PostgreSQL connection for the intended
database, using a role with schema change permissions.

```bash
pnpm db:status
pnpm db:migrate
pnpm db:status --exit-code
```

Run pending migrations before deploying code that depends on them. Migration `001` can run
while the previous release is serving traffic. If a table lock blocks the schema change for
five seconds, the migration rolls back and can be retried. For a fresh development database, seed the base
tables first. Keep migration `001` applied during an application rollback to preserve session
revocation history.

dbmate applies the SQL in `migrations/` in version order and records applied versions in the
target database’s `schema_migrations` table. Leave applied files in place and add a new
migration for later schema changes.

## Code quality

| Command             | Purpose                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `pnpm lint`         | Run Oxlint; warnings fail the check.                                       |
| `pnpm lint:fix`     | Apply safe lint fixes.                                                     |
| `pnpm format`       | Format supported files with Oxfmt, including Tailwind class sorting.       |
| `pnpm format:check` | Check formatting without changing files.                                   |
| `pnpm typecheck`    | Run TypeScript checks without requiring a build or production credentials. |
| `pnpm test`         | Run the regression tests with mocked saves and database calls.             |
| `pnpm check`        | Run lint, formatting, type checks and tests.                               |

GitHub Actions runs these checks, a production smoke test, and PostgreSQL migration and purchase tests for pull requests and pushes to `main`.
To run the PostgreSQL tests locally, set `STRECK_TEST_CONTAINER` and
`STRECK_TEST_DATABASE_URL` to a disposable Docker container and its published connection URL,
then run `pnpm test:streck-db`.
`pnpm build` runs Oxlint and the formatting check before building Next.js.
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
