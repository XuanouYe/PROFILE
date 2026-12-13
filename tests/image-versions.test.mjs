import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {versionOutputImages} from '../scripts/image-versions.mjs';

for (const base of ['', '/PROFILE']) test(`replacing a same-name image changes its URL at ${base || '/'}`, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'profile-images-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  await fs.mkdir(path.join(root, 'work'), {recursive: true});
  await fs.mkdir(path.join(root, 'assets'), {recursive: true});
  const image = path.join(root, 'assets/photo.png');
  const htmlFile = path.join(root, 'work/index.html');
  const source = `<img src="${base}/assets/photo.png"><img src='../assets/photo.png?size=large&amp;v=old#crop'>
    <img src="https://elsewhere.test/photo.png"><img src="//cdn.test/photo.png"><img src="data:image/png;base64,abc">
    <img data-src="missing.png" src="../assets/photo.png"><a href="../assets/photo.png">Download</a>`;
  const hash = data => createHash('sha256').update(data).digest('hex').slice(0, 12);
  await fs.writeFile(image, 'original image');
  await fs.writeFile(htmlFile, source);
  await versionOutputImages(root, base);
  const first = await fs.readFile(htmlFile, 'utf8');
  assert.ok(first.includes(`src="${base}/assets/photo.png?v=${hash('original image')}"`));
  assert.ok(first.includes(`src='../assets/photo.png?size=large&amp;v=${hash('original image')}#crop'`));
  assert.ok(first.includes('<img src="https://elsewhere.test/photo.png">'));
  assert.ok(first.includes('<img src="//cdn.test/photo.png">'));
  assert.ok(first.includes('<img src="data:image/png;base64,abc">'));
  assert.ok(first.includes('data-src="missing.png"'));
  assert.ok(first.includes('<a href="../assets/photo.png">Download</a>'));
  await versionOutputImages(root, base);
  assert.equal(await fs.readFile(htmlFile, 'utf8'), first, 'unchanged images keep stable URLs');
  await fs.writeFile(image, 'edited image');
  await versionOutputImages(root, base);
  const second = await fs.readFile(htmlFile, 'utf8');
  assert.ok(second.includes(`src="${base}/assets/photo.png?v=${hash('edited image')}"`));
  assert.ok(!second.includes(hash('original image')));
});
