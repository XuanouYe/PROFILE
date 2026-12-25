import fs from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {loadEntries} from './content.mjs';
import {pendingRelationships} from './relationships.mjs';

const entries = await loadEntries(process.cwd());
const changes = pendingRelationships(entries);
if (process.argv.includes('--check')) {
  if (changes.size) {
    console.error('Run node scripts/sync-related.mjs to update:', ...changes.keys());
    process.exitCode = 1;
  }
} else {
  for (const file of await fs.readdir('content/entries', {recursive:true})) {
    if (!file.endsWith('.md')) continue;
    const slug = path.basename(file, '.md');
    if (!changes.has(slug)) continue;
    const target = path.join('content/entries', file);
    const source = await fs.readFile(target, 'utf8');
    const [, newline, header] = source.match(/^---(\r?\n)([\s\S]*?)\r?\n---\r?\n/);
    const doc = YAML.parseDocument(header);
    if (doc.get('slug') !== slug) throw new Error('Unexpected slug in ' + target);
    const slugs = changes.get(slug);
    // Replace only the sequence, keeping other YAML formatting and prose intact.
    const list = slugs.length ? newline + slugs.map(id => '  - ' + id).join(newline) : ' []';
    const node = doc.get('related', true);
    let next;
    if (node) {
      const [start, end] = node.range;
      const trailing = header.slice(start,end).match(/\s*$/)[0];
      next = header.slice(0,start).trimEnd() + list + trailing + header.slice(end);
    } else {
      next = header + newline + 'related:' + list;
    }
    const expected = {...doc.toJS(), related:slugs};
    if (JSON.stringify(YAML.parse(next)) !== JSON.stringify(expected)) throw new Error('Unexpected YAML change in ' + target);
    await fs.writeFile(target, source.replace(header, () => next));
    changes.delete(slug);
    console.log('Updated', slug);
  }
  if (changes.size) throw new Error('Missing matching filenames for ' + [...changes.keys()].join(', '));
}
if (!changes.size) console.log('Performance relationships are in sync.');
