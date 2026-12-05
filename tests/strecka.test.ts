import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as jsxRuntime from 'react/jsx-runtime';
import { elements } from './elements.ts';
import ts from 'typescript';

type StreckaProps = {
  children?: unknown;
  'aria-busy'?: boolean;
  'aria-label'?: string;
  disabled?: boolean;
  role?: string;
  value?: string | number;
  readOnly?: boolean;
  action?: (form: Pick<FormData, 'get'>) => Promise<void>;
  onClick?: (event?: { preventDefault(): void }) => void;
  onChange?: (event: { target: { value: string } }) => void;
};

type Purchase = { id: string; amount: number; confirm: () => void; reject: (error: Error) => void };

// Exercise the real component handlers with deferred saves and a minimal hook host.
function setup() {
  const slots: unknown[] = [];
  let cursor = 0;
  const calls: Purchase[] = [];
  const refreshes: boolean[] = [];
  let purchaseNumber = 0;
  const react = {
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (value: unknown) => {
          slots[index] = typeof value === 'function' ? value(slots[index]) : value;
        },
      ];
    },
    useRef(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
  };
  const exports = {} as typeof import('../app/ui/dashboard/buttons');
  const source = ts.transpileModule(readFileSync('app/ui/dashboard/buttons.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(source, {
    exports,
    crypto: { randomUUID: () => `purchase-${++purchaseNumber}` },
    require(name: string) {
      if (name === 'react') return react;
      if (name === 'react/jsx-runtime') return jsxRuntime;
      if (name === 'next/navigation')
        return { useRouter: () => ({ refresh: () => refreshes.push(true) }) };
      if (name === 'next/image') return { default: 'img' };
      if (name.endsWith('.png')) return { default: '' };
      if (name === '@/app/lib/streck-actions')
        return {
          strecka: (amount: number, id: string) =>
            new Promise((resolve, reject) =>
              calls.push({ id, amount, confirm: () => resolve({ id }), reject }),
            ),
        };
      throw new Error(`Unexpected import: ${name}`);
    },
  });
  function render() {
    cursor = 0;
    return exports.Strecka({ role: 'Marskalk' });
  }
  function find(tree: unknown, predicate: (node: React.ReactElement<StreckaProps>) => boolean) {
    return [...elements<StreckaProps>(tree)].find(predicate);
  }
  const byType = (tree: unknown, type: string) => find(tree, (node) => node.type === type);
  byType(render(), 'button')!.props.onClick!({ preventDefault() {} });
  return { render, find, byType, calls, refreshes };
}

test('rapid submissions save once, lock controls, and allow a later intentional streck', async () => {
  const h = setup();
  const form = { get: () => '1' };
  const submit = h.byType(h.render(), 'form')!.props.action!;
  const first = submit(form);
  await submit(form); // Same handler, before the pending render.
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].amount, 1);
  const pending = h.render();
  assert.equal(h.byType(pending, 'button')!.props.disabled, true);
  assert.equal(h.byType(pending, 'fieldset')!.props.disabled, true);
  assert.equal(h.byType(pending, 'form')!.props['aria-busy'], true);
  assert.ok(h.find(pending, (node) => node.props?.children === 'Sparar...'));
  await h.byType(pending, 'form')!.props.action!(form);
  assert.equal(h.calls.length, 1);
  assert.equal(h.byType(pending, 'output'), undefined);
  assert.equal(h.refreshes.length, 0);
  h.calls[0].confirm();
  await first;
  assert.equal(h.byType(h.render(), 'output')!.props.children, 'Streckningen sparades.');
  assert.equal(h.refreshes.length, 1);
  assert.equal(h.byType(h.render(), 'form'), undefined);
  const opener = h.byType(h.render(), 'button');
  assert.ok(opener);
  assert.equal(opener.props.disabled, false);
  opener.props.onClick!({ preventDefault() {} });
  const next = h.byType(h.render(), 'form')!.props.action!(form);
  assert.equal(h.calls.length, 2);
  assert.notEqual(h.calls[0].id, h.calls[1].id);
  h.calls[1].confirm();
  await next;
});

test('an uncertain result keeps the same amount and purchase ID for retry', async () => {
  const h = setup();
  h.byType(h.render(), 'input')!.props.onChange!({ target: { value: '3' } });
  const first = h.byType(h.render(), 'form')!.props.action!({ get: () => '3' });
  h.calls[0].reject(new Error('Save failed'));
  await first;
  const failed = h.render();
  assert.ok(h.find(failed, (node) => node.props?.role === 'alert'));
  assert.equal(h.byType(failed, 'input')!.props.value, 3);
  assert.equal(h.byType(failed, 'fieldset')!.props.disabled, false);
  assert.equal(h.byType(failed, 'input')!.props.readOnly, true);
  assert.equal(h.refreshes.length, 0);
  const retry = h.byType(failed, 'form')!.props.action!({ get: () => '4' });
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[1].id, h.calls[0].id);
  assert.equal(h.calls[1].amount, 3);
  h.calls[1].confirm();
  await retry;
});

test('invalid amounts do not save and leave the form available for correction', async () => {
  const h = setup();
  for (const value of ['', '0', '-1', '1.5', '1001', 'not-a-number']) {
    await h.byType(h.render(), 'form')!.props.action!({ get: () => value });
    assert.equal(h.calls.length, 0);
    assert.ok(h.find(h.render(), (node) => node.props?.role === 'alert'));
    assert.equal(h.byType(h.render(), 'fieldset')!.props.disabled, false);
  }
});

test('clearing the amount stays editable and the plus control restores one streck', async () => {
  const h = setup();
  h.byType(h.render(), 'input')!.props.onChange!({ target: { value: '' } });
  assert.equal(h.byType(h.render(), 'input')!.props.value, '');
  h.find(h.render(), (node) => node.props?.['aria-label'] === 'Öka antal streck')!.props.onClick!();
  assert.equal(h.byType(h.render(), 'input')!.props.value, 1);
  const save = h.byType(h.render(), 'form')!.props.action!({ get: () => '1' });
  assert.equal(h.calls[0].amount, 1);
  h.calls[0].confirm();
  await save;
});
