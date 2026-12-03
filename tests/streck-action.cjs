const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = ts.transpileModule(readFileSync('app/lib/streck-actions.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

module.exports = function loadStreckAction(getSessionIdentity, sql) {
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    require(name) {
      if (name === '@/auth') return { getSessionIdentity };
      if (name === '@vercel/postgres') return { sql };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports.strecka;
};
