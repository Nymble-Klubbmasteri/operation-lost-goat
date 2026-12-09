import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as drizzle from 'drizzle-orm';

const source = ts.transpileModule(readFileSync('app/lib/streck-actions.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

export function loadStreckAction(
  getSessionIdentity: () => Promise<{ user: { id: string } } | null>,
  executeSql: (statement: drizzle.SQL) => Promise<unknown>,
) {
  const exports = {} as typeof import('../app/lib/streck-actions');
  vm.runInNewContext(source, {
    exports,
    require(name: string) {
      if (name === '@/auth') return { getSessionIdentity };
      if (name === './db') return { executeSql };
      if (name === 'drizzle-orm') return drizzle;
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports.strecka;
}
