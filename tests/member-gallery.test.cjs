const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function setup(members) {
  const states = new Map();
  let current = 0;
  let cursor = 0;
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(readFileSync('app/components/member-gallery.tsx', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    }).outputText,
    {
      exports,
      require(name) {
        if (name === 'react')
          return {
            useState(initial) {
              const key = `${current}:${cursor++}`;
              if (!states.has(key)) states.set(key, initial);
              return [
                states.get(key),
                (value) =>
                  states.set(key, typeof value === 'function' ? value(states.get(key)) : value),
              ];
            },
          };
        if (name === 'react/jsx-runtime') return require(name);
        if (name === 'next/image') return { default: 'img' };
        if (name.endsWith('.jpg')) return { default: '/placeholder.jpg' };
        throw new Error(`Unexpected dependency ${name}`);
      },
    },
  );
  const gallery = () => exports.default({ members });
  function render(index = 0) {
    current = index;
    cursor = 0;
    const card = gallery().props.children[index];
    return card.type(card.props);
  }
  return { gallery, render };
}
function all(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  return [
    ...(predicate(node) ? [node] : []),
    ...[node.props?.children].flat(Infinity).flatMap((child) => all(child, predicate)),
  ];
}
const images = (tree) => all(tree, (node) => node.type === 'img');
const button = (tree) => all(tree, (node) => node.type === 'button')[0];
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
  button(h.render()).props.onClick();
  const pending = h.render();
  assert.equal(images(pending).length, 2);
  assert.equal(button(pending).props['aria-busy'], true);
  assert.match(images(pending)[0].props.className, /opacity-100/);
  assert.match(images(pending)[1].props.className, /opacity-0/);
  images(pending)[1].props.onLoad();
  const loaded = h.render();
  assert.equal(button(loaded).props['aria-busy'], false);
  assert.match(images(loaded)[1].props.className, /opacity-100/);
  button(loaded).props.onClick();
  button(h.render()).props.onClick();
  assert.equal(images(h.render()).length, 2);
  assert.match(images(h.render())[1].props.className, /opacity-100/);
});

test('failed alternates keep the nice image and can be retried', () => {
  const h = setup([fixture]);
  button(h.render()).props.onClick();
  images(h.render())[1].props.onError();
  const failed = h.render();
  assert.equal(images(failed).length, 1);
  assert.equal(button(failed).props['aria-pressed'], false);
  assert.ok(
    all(failed, (node) => node.type === 'output')[0].props.children.includes('försöka igen'),
  );
  button(failed).props.onClick();
  assert.equal(images(h.render()).length, 2);
});

test('toggling back while loading does not reveal the alternate when it finishes', () => {
  const h = setup([fixture]);
  button(h.render()).props.onClick();
  const load = images(h.render())[1].props.onLoad;
  button(h.render()).props.onClick();
  load();
  assert.match(images(h.render())[0].props.className, /opacity-100/);
  assert.match(images(h.render())[1].props.className, /opacity-0/);
});

test('empty groups render normally and alphabetical groups do not mutate their input', () => {
  const empty = setup([]).gallery();
  assert.equal(empty.props.children, 'Inga medlemmar att visa.');
  const members = [
    { ...fixture, role: 'WraQ', name: 'Z' },
    { ...fixture, role: 'WraQ', name: 'A' },
  ];
  const tree = setup(members).gallery();
  assert.equal(tree.props.children[0].props.member.name, 'A');
  assert.equal(members[0].name, 'Z');
});
