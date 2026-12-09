import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as effect from 'effect';
import ts from 'typescript';
import * as utils from '../app/lib/utils.ts';

const { eventWorkStartDateTime, eventIsReportable } = (() => {
  const exports = {} as typeof import('../app/lib/event-time');
  const compiled = ts.transpileModule(readFileSync('app/lib/event-time.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    require(name: string) {
      if (name === 'effect') return effect;
      assert.equal(name, './utils');
      return utils;
    },
  });
  return exports;
})();

test('calendar dates display and filter by the intended day around midnight in Stockholm', () => {
  assert.equal(utils.stockholmCalendarDate(new Date('2026-07-14T22:30:00Z')), '2026-07-15');
  assert.equal(utils.stockholmCalendarDate(new Date('2026-12-05T23:30:00Z')), '2026-12-06');
  assert.equal(utils.formatCalendarDate('2026-07-15'), '2026-07-15');
  assert.equal(utils.formatCalendarDate(null), '—');
});

test('reporting uses Stockholm work times in summer and winter', () => {
  const shift = { date: '2026-07-15', start_work_time: '18:30', type: 4 };
  assert.equal(eventWorkStartDateTime(shift)?.toISOString(), '2026-07-15T16:30:00.000Z');
  assert.equal(
    eventWorkStartDateTime({ ...shift, date: '2026-12-06' })?.toISOString(),
    '2026-12-06T17:30:00.000Z',
  );
  assert.equal(eventIsReportable(shift, new Date('2026-07-15T16:29:59Z')), false);
  assert.equal(eventIsReportable(shift, new Date('2026-07-15T16:30:00Z')), true);
  assert.equal(eventIsReportable({ ...shift, start_work_time: '' }), false);
  assert.equal(eventIsReportable({ ...shift, date: null }), false);
});
