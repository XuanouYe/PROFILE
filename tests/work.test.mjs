import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

test('work portfolio assets, section links and notebook navigation work on Pages', async () => {
  const base = '/PROFILE';
  const output = '.preview/work-test';
  execFileSync(process.execPath, ['scripts/build.mjs'], {
    env: {...process.env, BASE_PATH: base, OUTPUT_DIR: output, CONTENT_ROOT: 'tests/fixtures', INCLUDE_EXAMPLES: 'true'}
  });
  const html = await fs.readFile(path.join(output, 'work/index.html'), 'utf8');
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'duplicate portfolio anchor');
  const links = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(match => match[1]);
  for (const section of ['development', 'engineering']) assert.ok(links.includes('#' + section));
  const page = new URL(base + '/work/', 'https://example.test');
  for (const link of links) {
    const target = new URL(link, page);
    if (target.origin !== page.origin) continue;
    assert.ok(target.pathname.startsWith(base + '/'), link);
    if (target.hash) assert.ok(ids.includes(target.hash.slice(1)), link);
    const file = target.pathname.slice(base.length + 1);
    await fs.access(path.join(output, file, file.endsWith('/') ? 'index.html' : ''));
  }
  assert.ok(links.some(link => new URL(link, page).href === page.origin + base + '/life/'));
});

test('portfolio has a clean merge and a complete thesis demo', async () => {
  const html = await fs.readFile('public/work/index.html', 'utf8');
  const css = await fs.readFile('public/work/work.css', 'utf8');
  assert.doesNotMatch(html + css, /^(?:<{7}|={7}|>{7})/m);
  assert.doesNotMatch(html, /thesis-specimen|casting-cam\.webp|half-cylinder|[\u4e00-\u9fff]/i);
  assert.match(html, /src="\.\/cam-en\.webp"/);
  assert.match(html, /VERICUT/);
  const stages = [...html.matchAll(/name="stage" id="(\w+)" aria-controls="(\w+)"( checked)?/g)];
  assert.deepEqual(stages.map(match => match[1]), ['verify', 'print', 'cast', 'mill']);
  assert.equal(stages.filter(match => match[3]).length, 1);
  for (const [, id, target] of stages) {
    assert.ok(html.includes('for="' + id + '"'));
    assert.ok(html.includes('id="' + target + '"'));
    assert.ok(html.includes('class="plot-' + id + '"'));
    assert.ok(css.includes('#' + id + ':checked ~ #' + target));
    assert.ok(css.includes('#' + id + ':checked ~ svg .plot-' + id));
  }
});
