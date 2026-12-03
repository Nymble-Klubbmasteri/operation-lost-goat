const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(file, dependencies) {
  const source = ts.transpileModule(readFileSync(`app/lib/${file}.ts`, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    performance,
    process: { env: process.env },
    require(name) {
      if (name === 'server-only') return {};
      if (name in dependencies) return dependencies[name];
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  return exports;
}

const purchase = load('streck-purchase', {});

module.exports = function loadStreckAction(auth, sql) {
  return load('streck-actions', {
    '@/auth': { auth },
    '@vercel/postgres': { sql },
    './streck-purchase': purchase,
  }).strecka;
};
module.exports.load = load;
module.exports.purchase = purchase;
