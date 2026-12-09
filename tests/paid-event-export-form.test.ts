import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as jsxRuntime from 'react/jsx-runtime';
import { elements } from './elements.ts';
import ts from 'typescript';

const source = ts.transpileModule(readFileSync('app/ui/admin/export/form.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

type ExportResponse = Response | { ok: true; blob: () => Promise<Blob> };
type FormProps = {
  children?: unknown;
  disabled?: boolean;
  role?: string;
  onSubmit?: (event: { preventDefault(): void }) => Promise<void>;
  onChange?: (event: { target: { value: string } }) => void;
};

function setup(fetch: (url: string) => Promise<ExportResponse>) {
  const exports = {} as typeof import('../app/ui/admin/export/form');
  const state: unknown[] = [];
  const downloads: { href: string; filename: string }[] = [];
  const blobs: Blob[] = [];
  const revokedUrls: string[] = [];
  let hook = 0;
  vm.runInNewContext(source, {
    exports,
    fetch,
    URLSearchParams,
    URL: {
      createObjectURL(blob: Blob) {
        blobs.push(blob);
        return 'blob:fixture-export';
      },
      revokeObjectURL(url: string) {
        revokedUrls.push(url);
      },
    },
    document: {
      createElement(tag: string) {
        assert.equal(tag, 'a');
        return {
          href: '',
          download: '',
          click() {
            downloads.push({ href: this.href, filename: this.download });
          },
        };
      },
    },
    require(name: string) {
      if (name === 'react/jsx-runtime') return jsxRuntime;
      if (name === '@/app/lib/utils') return { stockholmCalendarDate: () => '2026-02-01' };
      if (name === 'react') {
        return {
          useState(initial: unknown) {
            const index = hook++;
            if (!(index in state))
              state[index] = typeof initial === 'function' ? initial() : initial;
            return [state[index], (value: unknown) => (state[index] = value)];
          },
        };
      }
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  function render() {
    hook = 0;
    return [...elements<FormProps>(exports.default())];
  }
  function submit() {
    return render()[0].props.onSubmit!({ preventDefault() {} });
  }
  return { render, submit, downloads, blobs, revokedUrls };
}

test('the form waits for the response body before downloading and reporting success', async () => {
  const response = Promise.withResolvers<ExportResponse>();
  const body = Promise.withResolvers<Blob>();
  const readingBody = Promise.withResolvers<void>();
  const form = setup((url) => {
    assert.equal(url, '/api/admin/export?date_from=2026-02-01&date_to=2026-02-28');
    return response.promise;
  });
  const endDate = form.render().filter(({ type }) => type === 'input')[1];
  endDate.props.onChange!({ target: { value: '2026-02-28' } });

  const submission = form.submit();
  const pending = form.render();
  assert.equal(pending.find(({ type }) => type === 'button')?.props.disabled, true);
  assert.ok(pending.some(({ props }) => props.children === 'Exporterar...'));
  response.resolve({
    ok: true,
    blob() {
      readingBody.resolve();
      return body.promise;
    },
  });
  await readingBody.promise;
  assert.equal(form.downloads.length, 0);
  assert.ok(!form.render().some(({ props }) => props.children === 'Exporterat!'));

  const json = JSON.stringify([{ id: 'fixture-event', workers: [] }]);
  body.resolve(new Blob([json], { type: 'application/json' }));
  await submission;
  assert.deepEqual(form.downloads, [
    { href: 'blob:fixture-export', filename: '2026-02-01_2026-02-28.json' },
  ]);
  assert.equal(await form.blobs[0].text(), json);
  assert.deepEqual(form.revokedUrls, ['blob:fixture-export']);
  const complete = form.render();
  assert.ok(complete.some(({ props }) => props.children === 'Exporterat!'));
  assert.equal(complete.find(({ type }) => type === 'button')?.props.disabled, false);
});

test('a date error leaves the form available for a successful retry', async () => {
  const requests: string[] = [];
  const form = setup(async (url) => {
    requests.push(url);
    return url.endsWith('date_to=2026-01-31')
      ? Response.json({ error: 'invalid_date_range' }, { status: 400 })
      : Response.json([]);
  });
  const endDate = form.render().filter(({ type }) => type === 'input')[1];
  endDate.props.onChange!({ target: { value: '2026-01-31' } });
  await form.submit();
  const invalid = form.render();
  assert.equal(
    invalid.find(({ props }) => props.role === 'alert')?.props.children,
    'Ange ett giltigt datumintervall.',
  );
  assert.equal(invalid.find(({ type }) => type === 'button')?.props.disabled, false);
  assert.equal(form.downloads.length, 0);

  endDate.props.onChange!({ target: { value: '2026-02-02' } });
  await form.submit();
  assert.deepEqual(requests, [
    '/api/admin/export?date_from=2026-02-01&date_to=2026-01-31',
    '/api/admin/export?date_from=2026-02-01&date_to=2026-02-02',
  ]);
  assert.equal(form.downloads.length, 1);
  assert.ok(!form.render().some(({ props }) => props.role === 'alert'));
});

test('server, connection, and response body failures never trigger a download', async () => {
  const failures: (() => Promise<ExportResponse>)[] = [
    async () => Response.json({ error: 'export_failed' }, { status: 500 }),
    async () => {
      throw new TypeError('Fixture connection failed');
    },
    async () => ({
      ok: true,
      blob: async () => {
        throw new TypeError('Fixture response ended early');
      },
    }),
  ];
  for (const fetch of failures) {
    const form = setup(fetch);
    await form.submit();
    const failed = form.render();
    assert.equal(
      failed.find(({ props }) => props.role === 'alert')?.props.children,
      'Exporten misslyckades. Försök igen.',
    );
    assert.equal(failed.find(({ type }) => type === 'button')?.props.disabled, false);
    assert.equal(form.downloads.length, 0);
  }
});
