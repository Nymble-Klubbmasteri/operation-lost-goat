const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

// Run the actual server action with an in-memory SQL boundary; never access a database.
const source = readFileSync('app/lib/actions.ts', 'utf8');
const parsed = ts.createSourceFile('actions.ts', source, ts.ScriptTarget.Latest, true);
const action = parsed.statements.find(
  (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'strecka',
);
assert.ok(action);
const compiled = ts.transpileModule(action.getText(parsed), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

async function purchase(input, balance, price = 20) {
  const queries = [];
  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    console,
    getStreckPrice: async () => ({ value: price }),
    revalidatePath() {},
    sql: async (parts, ...values) => {
      const query = parts.join('?');
      queries.push({ query, values });
      return { rows: query.includes('SELECT balance') ? [{ balance }] : [] };
    },
  });
  await exports.strecka('test-user', input);
  const update = queries.find(({ query }) => query.includes('UPDATE users'));
  const insert = queries.find(({ query }) => query.includes('INSERT INTO streck'));
  return {
    deduction: update?.values[0],
    recordedAmount: insert?.values[1],
    recordedCount: insert?.values[2],
    updateCount: queries.filter(({ query }) => query.includes('UPDATE users')).length,
  };
}

for (const balance of [1000, 100, 20, 0, -100]) {
  for (const price of [20, 30]) {
    test(`777 costs exactly 100 and records seven streck (balance ${balance}, price ${price})`, async () => {
      assert.deepEqual(await purchase(777, balance, price), {
        deduction: 100,
        recordedAmount: 100,
        recordedCount: 7,
        updateCount: 1,
      });
    });
  }
}

for (const [input, balance, expected] of [
  [7, 1000, 140],
  [7, -100, 175],
  [7, 0, 170],
  [1, 100, 20],
  [776, 20000, 15520],
  [778, 20000, 15560],
]) {
  test(`ordinary input ${input} retains existing pricing at balance ${balance}`, async () => {
    const result = await purchase(input, balance);
    assert.equal(result.deduction, expected);
    assert.equal(result.recordedAmount, expected);
    assert.equal(result.recordedCount, input);
  });
}

test('zero streck does not charge or record a purchase', async () => {
  assert.equal((await purchase(0, 100)).updateCount, 0);
});
