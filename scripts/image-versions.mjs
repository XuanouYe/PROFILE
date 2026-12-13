import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {escape as esc} from './content.mjs';

// Version the rendered pages, so Markdown images, the home cover and copied
// portfolio pages all get the same cache behavior without editing their sources.
export async function versionOutputImages(root, base = '') {
  const origin = 'https://site.invalid';
  const versions = new Map();
  async function version(src, page) {
    const target = new URL(src.replaceAll('&amp;', '&'), page);
    if (target.origin !== origin || !target.pathname.startsWith(base + '/')) return src;
    const file = path.resolve(root, '.' + decodeURIComponent(target.pathname.slice(base.length)));
    if (!file.startsWith(path.resolve(root) + path.sep)) return src;
    if (!versions.has(file)) {
      versions.set(file, createHash('sha256').update(await fs.readFile(file)).digest('hex').slice(0, 12));
    }
    // Keep relative paths relative and preserve other query parameters/fragments.
    const reference = src.replaceAll('&amp;', '&').split(/[?#]/, 1)[0];
    target.searchParams.set('v', versions.get(file));
    return esc(reference + target.search + target.hash);
  }
  async function visit(dir) {
    for (const entry of await fs.readdir(dir, {withFileTypes: true})) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) { await visit(file); continue; }
      if (!entry.name.endsWith('.html')) continue;
      const page = new URL(base + '/' + path.relative(root, file).split(path.sep).join('/'), origin);
      const html = await fs.readFile(file, 'utf8');
      let output = '', end = 0;
      for (const match of html.matchAll(/<img\b[^>]*?\ssrc\s*=\s*(["'])(.*?)\1/gi)) {
        const start = match.index + match[0].length - match[2].length - 1;
        output += html.slice(end, start) + await version(match[2], page);
        end = start + match[2].length;
      }
      if (end) await fs.writeFile(file, output + html.slice(end));
    }
  }
  await visit(root);
}
