import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = ts.transpileModule(readFileSync('app/lib/streck-actions.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

export function loadStreckAction(
  getSessionIdentity: () => Promise<{ user: { id: string }; sessionVersion?: number } | null>,
  sql: (parts: TemplateStringsArray, ...values: (string | number)[]) => Promise<unknown>,
) {
  const exports = {} as typeof import('../app/lib/streck-actions');
  vm.runInNewContext(source, {
    exports,
    require(name: string) {
      if (name === '@/auth') return { getSessionIdentity };
      if (name === '@vercel/postgres') return { sql };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports.strecka;
}
