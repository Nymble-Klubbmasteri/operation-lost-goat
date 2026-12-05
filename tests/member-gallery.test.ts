import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { isValidElement, type ReactElement } from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { elements } from './elements.ts';
import ts from 'typescript';

type Member = Pick<
  import('../app/lib/definitions').DisplayUser,
  'name' | 'role' | 'nickname' | 'image_nice_url' | 'image_chaotic_url'
>;
type GalleryProps = {
  children?: unknown;
  'aria-busy'?: boolean;
  'aria-pressed'?: boolean;
  className?: string;
  fetchPriority?: string;
  src?: string;
  onClick?: () => void;
  onError?: () => void;
  onLoad?: () => void;
};
type CardProps = { member: Member };

function setup(members: Member[], { readyState = 'complete', idleSupported = true } = {}) {
  const states = new Map<string, unknown>();
  const effectKeys = new Set<string>();
  const pendingEffects: (() => (() => void) | void)[] = [];
  const cleanup: ((() => void) | void)[] = [];
  const listeners = new Map<string, () => void>();
  const scheduled = new Map<number, () => void>();
  let nextId = 0;
  const schedule = (callback: () => void) => {
    const id = ++nextId;
    scheduled.set(id, callback);
    return id;
  };
  const window = {
    addEventListener: (event: string, callback: () => void) => listeners.set(event, callback),
    removeEventListener: (event: string) => listeners.delete(event),
    ...(idleSupported
      ? { requestIdleCallback: schedule, cancelIdleCallback: (id: number) => scheduled.delete(id) }
      : {}),
  };
  let current: string | number = 0;
  let cursor = 0;
  const exports = {} as { default: (props: { members: Member[] }) => ReactElement<GalleryProps> };
  vm.runInNewContext(
    ts.transpileModule(readFileSync('app/components/member-gallery.tsx', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      window,
      document: { readyState },
      setTimeout: schedule,
      clearTimeout: (id: number) => scheduled.delete(id),
      require(name: string) {
        if (name === 'react')
          return {
            useEffect(callback: () => (() => void) | void) {
              const key = `${current}:${cursor++}`;
              if (!effectKeys.has(key)) {
                effectKeys.add(key);
                pendingEffects.push(callback);
              }
            },
            useState(initial: unknown) {
              const key = `${current}:${cursor++}`;
              if (!states.has(key)) states.set(key, initial);
              return [
                states.get(key),
                (value: unknown) =>
                  states.set(key, typeof value === 'function' ? value(states.get(key)) : value),
              ];
            },
          };
        if (name === 'react/jsx-runtime') return jsxRuntime;
        if (name === 'next/image') return { default: 'img' };
        if (name.endsWith('.jpg')) return { default: '/placeholder.jpg' };
        throw new Error(`Unexpected dependency ${name}`);
      },
    },
  );
  const gallery = () => {
    current = 'gallery';
    cursor = 0;
    return exports.default({ members });
  };
  function render(index = 0) {
    const card = cards(gallery())[index];
    current = index;
    cursor = 0;
    return card.type(card.props);
  }
  return {
    gallery,
    render,
    flushEffects() {
      pendingEffects.splice(0).forEach((effect) => cleanup.push(effect()));
    },
    loadPage() {
      listeners.get('load')?.();
    },
    runBackground() {
      const callbacks = [...scheduled.values()];
      scheduled.clear();
      callbacks.forEach((callback) => callback());
    },
    unmount() {
      cleanup.forEach((callback) => callback?.());
    },
    scheduled,
    listeners,
  };
}
function cards(tree: ReactElement<GalleryProps>) {
  const { children } = tree.props;
  assert.ok(Array.isArray(children));
  return children.map((child: unknown) => {
    assert.ok(isValidElement<CardProps>(child) && typeof child.type === 'function');
    return {
      type: child.type as (props: CardProps) => ReactElement<GalleryProps>,
      props: child.props,
    };
  });
}
const images = (tree: unknown) =>
  [...elements<GalleryProps>(tree)].filter((node) => node.type === 'img');
const button = (tree: unknown) =>
  [...elements<GalleryProps>(tree)].find((node) => node.type === 'button')!;
const output = (tree: unknown) =>
  [...elements<GalleryProps>(tree)].find((node) => node.type === 'output');
const fixture = {
  name: 'Medlem',
  role: 'Marskalk',
  image_nice_url: '/nice.png',
  image_chaotic_url: '/alternate.png',
  nickname: 'Smeknamn',
};

test('initial cards mount only the nice image', () => {
  const h = setup([fixture, { ...fixture, name: 'Annan medlem' }]);
  for (const index of [0, 1]) {
    const tree = h.render(index);
    assert.equal(images(tree).length, 1);
    assert.equal(images(tree)[0].props.src, '/nice.png');
  }
});

test('first interaction loads the alternate without blanking the current image', () => {
  const h = setup([fixture]);
  button(h.render()).props.onClick!();
  const pending = h.render();
  assert.equal(images(pending).length, 2);
  assert.equal(button(pending).props['aria-busy'], true);
  assert.match(images(pending)[0].props.className ?? '', /opacity-100/);
  assert.match(images(pending)[1].props.className ?? '', /opacity-0/);
  images(pending)[1].props.onLoad!();
  const loaded = h.render();
  assert.equal(button(loaded).props['aria-busy'], false);
  assert.match(images(loaded)[1].props.className ?? '', /opacity-100/);
  button(loaded).props.onClick!();
  button(h.render()).props.onClick!();
  assert.equal(images(h.render()).length, 2);
  assert.match(images(h.render())[1].props.className ?? '', /opacity-100/);
});

test('failed alternates keep the nice image and can be retried', () => {
  const h = setup([fixture]);
  button(h.render()).props.onClick!();
  images(h.render())[1].props.onError!();
  const failed = h.render();
  assert.equal(images(failed).length, 1);
  assert.equal(button(failed).props['aria-pressed'], false);
  assert.ok(String(output(failed)?.props.children).includes('försöka igen'));
  button(failed).props.onClick!();
  assert.equal(images(h.render()).length, 2);
});

test('toggling back while loading does not reveal the alternate when it finishes', () => {
  const h = setup([fixture]);
  button(h.render()).props.onClick!();
  const load = images(h.render())[1].props.onLoad!;
  button(h.render()).props.onClick!();
  load();
  assert.match(images(h.render())[0].props.className ?? '', /opacity-100/);
  assert.match(images(h.render())[1].props.className ?? '', /opacity-0/);
});

test('empty groups render normally and alphabetical groups do not mutate their input', () => {
  const empty = setup([]).gallery();
  assert.equal(empty.props.children, 'Inga medlemmar att visa.');
  const members = [
    { ...fixture, role: 'WraQ', name: 'Z' },
    { ...fixture, role: 'WraQ', name: 'A' },
  ];
  const tree = setup(members).gallery();
  assert.equal(cards(tree)[0].props.member.name, 'A');
  assert.equal(members[0].name, 'Z');
});

test('background photos wait for page load, idle time and their first photo', () => {
  const h = setup([fixture, { ...fixture, name: 'Annan medlem' }], { readyState: 'loading' });
  images(h.render())[0].props.onLoad!();
  h.flushEffects();
  assert.equal(h.scheduled.size, 0);
  h.runBackground();
  assert.equal(images(h.render()).length, 1);
  h.loadPage();
  assert.equal(images(h.render()).length, 1);
  h.runBackground();
  const background = h.render();
  assert.equal(images(background).length, 2);
  assert.equal(images(background)[1].props.fetchPriority, 'low');
  assert.equal(button(background).props['aria-pressed'], false);
  assert.equal(button(background).props['aria-busy'], false);
  assert.equal(images(h.render(1)).length, 1);
  images(h.render(1))[0].props.onLoad!();
  assert.equal(images(h.render(1)).length, 2);
  images(background)[1].props.onLoad!();
  button(h.render()).props.onClick!();
  assert.equal(button(h.render()).props['aria-busy'], false);
  assert.match(images(h.render())[1].props.className ?? '', /opacity-100/);
});

test('a tap before preloading requests the alternate immediately at normal priority', () => {
  const h = setup([fixture], { readyState: 'loading' });
  button(h.render()).props.onClick!();
  assert.equal(images(h.render()).length, 2);
  assert.equal(images(h.render())[1].props.fetchPriority, 'auto');
});

test('idle fallback works after client navigation and failed preloads retry on tap', () => {
  const h = setup([fixture], { idleSupported: false });
  images(h.render())[0].props.onLoad!();
  h.flushEffects();
  assert.equal(images(h.render()).length, 1);
  h.runBackground();
  images(h.render())[1].props.onError!();
  assert.equal(images(h.render()).length, 1);
  assert.equal(output(h.render()), undefined);
  button(h.render()).props.onClick!();
  assert.equal(images(h.render()).length, 2);
  images(h.render())[1].props.onLoad!();
  assert.match(images(h.render())[1].props.className ?? '', /opacity-100/);
});

for (const options of [{ readyState: 'loading' }, {}, { idleSupported: false }]) {
  test(`unmount cancels pending background work: ${JSON.stringify(options)}`, () => {
    const h = setup([fixture], options);
    h.render();
    h.flushEffects();
    h.unmount();
    assert.equal(h.listeners.size, 0);
    assert.equal(h.scheduled.size, 0);
  });
}
