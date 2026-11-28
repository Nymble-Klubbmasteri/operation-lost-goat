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

## Code quality

Use Node.js 24 and install the locked dependencies with `npm ci`.

| Command | Purpose |
| --- | --- |
| `npm run lint` | Run Oxlint; warnings fail the check. |
| `npm run lint:fix` | Apply safe lint fixes. |
| `npm run format` | Format supported files with Oxfmt, including Tailwind class sorting. |
| `npm run format:check` | Check formatting without changing files. |
| `npm run typecheck` | Run TypeScript checks without requiring a build or production credentials. |
| `npm test` | Run the regression tests with mocked saves and database calls. |
| `npm run check` | Run lint, formatting, type checks and tests. |

GitHub Actions runs `npm run check` for pull requests and pushes to `main`.
`npm run build` runs Oxlint and the formatting check before building Next.js.
A full build still requires the application environment variables.

VS Code recommends the official Oxc extension and uses it for format-on-save.
The same checked-in configuration is used by the editor, command line and CI.

The lint configuration preserves the supported rules from the previous
`next/core-web-vitals` setup and adds native JavaScript/TypeScript correctness
checks that do not require type information. Unused variables remain allowed,
as they were previously. React's old `no-deprecated` rule has no native Oxlint
equivalent and is omitted; `jsx-uses-react` and `jsx-uses-vars` are unnecessary
with Oxlint's JSX handling. Type checking is provided separately by TypeScript.
Generated files, build output, local environment files and credentials remain
excluded through `.gitignore` and the tools' `ignorePatterns` settings.

## **TODO MVP:**

* [X] Streck ska sparas
* [X] Rollbaserade förändringar
* [X] Skriva upp sig på event
* [X] Se vilka som är uppskrivna på event
* [X] Inte kunna signa upp sig till event som är passerade
* [X] Inte kunna signa upp sig till event som man inte får jobba
* [X] Inte kunna signa upp sig till event som är fyllda
* [X] Inte kunna ta bort sig 3 dar innan event
* [X] Faktiskt gömma admin & marskalkssaker
* [X] Inte kunna sätta lösenord kortare än 6 karaktärer
* [X] Edit profile text
* [X] Inte kunna se event som man inte ska kunna se (killing för betalpass osv)
* [X] Admin kan ta bort användare från event

## TODO:

* [X] Topplista på streck
* [X] Bilder
* [X] Likes/Dislikes
* [X] Utsida
* [X] Hur många streck streckades senaste 24 timmarna
