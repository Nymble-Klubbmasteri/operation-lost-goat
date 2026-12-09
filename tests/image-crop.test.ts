import assert from 'node:assert/strict';
import * as crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as zod from 'zod';

import * as drizzle from 'drizzle-orm';
import * as pgCore from 'drizzle-orm/pg-core';
import * as schema from '../app/lib/db-schema.ts';
import { drizzleReads } from './drizzle-database.ts';

const profileActions = ts.transpileModule(readFileSync('app/lib/actions.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function cropper({
  sizes = [1000],
  decodeError = false,
  contextAvailable = true,
}: { sizes?: (number | null)[]; decodeError?: boolean; contextAvailable?: boolean } = {}) {
  const calls: unknown[][] = [];
  const qualities: number[] = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () =>
      contextAvailable
        ? {
            fillRect: (...args: unknown[]) => calls.push(['fill', ...args]),
            drawImage: (...args: unknown[]) => calls.push(['draw', ...args.slice(1)]),
          }
        : null,
    toBlob: (callback: BlobCallback, type: string, quality: number) => {
      qualities.push(quality);
      const size = sizes[Math.min(qualities.length - 1, sizes.length - 1)];
      callback(size === null ? null : new Blob([new Uint8Array(size)], { type }));
    },
  };
  const exports = {} as typeof import('../app/ui/profile/crop-image');
  vm.runInNewContext(
    ts.transpileModule(readFileSync('app/ui/profile/crop-image.ts', 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      File,
      Image: class {
        naturalWidth = 1600;
        naturalHeight = 900;
        async decode() {
          if (decodeError) throw new Error('decode failed');
        }
      },
      document: { createElement: () => canvas },
    },
  );
  return { cropImage: exports.cropImage, canvas, calls, qualities };
}
const area = { x: 400, y: 100, width: 700, height: 700 };

test('crop exports the selected source pixels as a bounded square JPEG File', async () => {
  const { cropImage, canvas, calls } = cropper();
  const file = await cropImage('blob:original', area, 'camera.photo.png');
  assert.equal(canvas.width, 512);
  assert.equal(canvas.height, 512);
  assert.deepEqual(calls, [
    ['fill', 0, 0, 512, 512],
    ['draw', 400, 100, 700, 700, 0, 0, 512, 512],
  ]);
  assert.ok(file instanceof File);
  assert.equal(file.name, 'camera.photo.jpg');
  assert.equal(file.type, 'image/jpeg');
  assert.ok(file.size <= 256 * 1024);
});

test('small image crops are not upscaled', async () => {
  const { cropImage, canvas } = cropper();
  await cropImage('blob:small', { x: 0, y: 0, width: 80, height: 80 }, 'small');
  assert.equal(canvas.width, 80);
  assert.equal(canvas.height, 80);
});

test('large JPEG output retries compression to keep two uploads below the request limit', async () => {
  const { cropImage, qualities } = cropper({ sizes: [300000, 270000, 200000] });
  const file = await cropImage('blob:original', area, 'photo.jpg');
  assert.deepEqual(qualities, [0.9, 0.75, 0.6]);
  assert.equal(file.size, 200000);
});

for (const sizes of [[300000], [null]]) {
  test(`failed or oversized encoding never produces an upload (${sizes})`, async () => {
    const { cropImage } = cropper({ sizes });
    await assert.rejects(cropImage('blob:original', area, 'photo.jpg'), /kunde inte sparas/);
  });
}

test('invalid crop coordinates never draw or encode a file', async () => {
  for (const invalid of [
    { ...area, x: -1 },
    { ...area, width: 0 },
    { ...area, height: NaN },
    { ...area, x: 1500 },
    { ...area, y: 800 },
  ]) {
    const { cropImage, calls, qualities } = cropper();
    await assert.rejects(cropImage('blob:original', invalid, 'photo.jpg'), /Ogiltigt/);
    assert.equal(calls.length, 0);
    assert.equal(qualities.length, 0);
  }
});

test('decode and canvas failures leave the upload uncommitted', async () => {
  for (const options of [{ decodeError: true }, { contextAvailable: false }]) {
    const { cropImage } = cropper(options);
    await assert.rejects(cropImage('blob:broken', area, 'photo.jpg'));
  }
});

test('server stores converted PNG data with PNG metadata even for a cropped JPEG', async () => {
  const source = readFileSync('app/lib/actions.ts', 'utf8');
  const parsed = ts.createSourceFile('actions.ts', source, ts.ScriptTarget.Latest, true);
  const upload = parsed.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === 'uploadToGCS',
  );
  assert.ok(upload);
  type SaveOptions = { metadata: { contentType: string } };
  const saves: { name: string; bytes: Buffer; options: SaveOptions }[] = [];
  const png = Buffer.from('converted PNG');
  const context = vm.createContext({
    Buffer,
    bucketName: 'fixture',
    storage: {
      file: (name: string) => ({
        save: async (bytes: Buffer, options: SaveOptions) => saves.push({ name, bytes, options }),
      }),
    },
    sharp: () => ({ png: () => ({ toBuffer: async () => png }) }),
  });
  vm.runInContext(ts.transpileModule(upload.getText(parsed), {}).outputText, context);
  const result = await context.uploadToGCS(
    new File(['JPEG'], 'crop.jpg', { type: 'image/jpeg' }),
    'users/test.png',
  );
  assert.equal(saves[0].bytes, png);
  assert.equal(saves[0].options.metadata.contentType, 'image/png');
  assert.equal(result, 'https://storage.googleapis.com/fixture/users/test.png');
});

function profileSave({ failUpload = false } = {}) {
  const uploads: string[] = [];
  const reports: unknown[] = [];
  const uploadFailure = new Error('Storage unavailable');
  const writes: { query: string; values: unknown[] }[] = [];
  const revalidated: string[] = [];
  const exports = {} as typeof import('../app/lib/actions');
  const modules: Record<string, unknown> = {
    './db': drizzleReads(async (query, values) => {
      writes.push({ query, values });
      return { rows: [{ id: 'fixture-user' }] };
    }),
    'drizzle-orm': drizzle,
    'drizzle-orm/pg-core': pgCore,
    './db-schema': schema,
    zod,
    'next/cache': { revalidatePath: (path: string) => revalidated.push(path) },
    'next/navigation': {},
    '@/auth': { auth: async () => ({ user: { id: 'fixture-user' } }) },
    'next-auth': {},
    bcrypt: {},
    './event-visibility': {},
    './data': {},
    './event-time': {},
    './utils': {},
    './event-editor': {},
    './accounting-actions': {},
    './report-unexpected-error': { reportUnexpectedError: (error: unknown) => reports.push(error) },
    './gcs': {
      getGCSClient: () => ({
        bucket: () => ({
          file: (name: string) => ({
            async save() {
              if (failUpload) throw uploadFailure;
              uploads.push(name);
            },
          }),
        }),
      }),
    },
    sharp: { default: () => ({ png: () => ({ toBuffer: async () => Buffer.from('PNG') }) }) },
    'node:crypto': crypto,
  };
  vm.runInNewContext(profileActions, {
    exports,
    Buffer,
    File,
    process: { env: { GCS_BUCKET_NAME: 'fixture' } },
    require(name: string) {
      assert.ok(name in modules, `Unexpected dependency: ${name}`);
      return modules[name];
    },
  });
  const form = new FormData();
  for (const [field, value] of Object.entries({
    name: 'Test member',
    email: 'member@example.test',
    password: '',
    likes: '',
    dislikes: '',
    nickname: '',
    food_pref: '',
  })) {
    form.set(field, value);
  }
  const update = () => exports.updateProfile({}, form);
  return { form, update, uploads, writes, revalidated, uploadFailure, reports };
}

test('replacing a profile photo writes a fresh URL on each save and leaves the other slot alone', async () => {
  const { form, update, uploads, writes, revalidated, reports } = profileSave();
  form.set('image_nice', new File(['crop'], 'cropped.jpg', { type: 'image/jpeg' }));
  form.set('image_chaotic', new File([], ''));
  assert.equal((await update()).saved, true);
  assert.equal((await update()).saved, true);
  assert.equal(uploads.length, 2);
  assert.match(uploads[0], /^users\/nice-fixture-user-.*\.png$/);
  assert.notEqual(uploads[0], uploads[1]);
  for (const { query } of writes) {
    assert.match(query, /"image_nice_url" = /);
    assert.doesNotMatch(query, /"image_chaotic_url" = |"password" = /);
  }
  for (const upload of uploads) {
    assert.ok(
      writes.some(({ values }) =>
        values.includes(`https://storage.googleapis.com/fixture/${upload}`),
      ),
    );
  }
  assert.deepEqual(revalidated, ['/dashboard/profile', '/dashboard/profile']);
  assert.deepEqual(reports, []);
});

test('an upload failure returns a visible error without saving the profile or its photo URLs', async () => {
  const { form, update, writes, revalidated, uploadFailure, reports } = profileSave({
    failUpload: true,
  });
  form.set('image_chaotic', new File(['crop'], 'cropped.jpg', { type: 'image/jpeg' }));
  const result = await update();
  assert.equal(result.message, 'Profilbilden kunde inte laddas upp. Försök igen.');
  assert.equal(result.saved, undefined);
  assert.deepEqual(writes, []);
  assert.deepEqual(revalidated, []);
  assert.deepEqual(reports, [uploadFailure]);
});
