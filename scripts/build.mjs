import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadEntries, escape as esc, subjects} from './content.mjs';
import {archiveUrl, articleIndex, displayTitle, localizedEntry, subjectLink} from './localized.mjs';
import {versionOutputImages} from './image-versions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await fs.readFile(path.join(root,'site.config.json'),'utf8'));
const base = (process.env.BASE_PATH ?? config.basePath).replace(/\/$/,'');
if (base && !/^\/[a-zA-Z0-9_/-]+$/.test(base)) throw new Error('basePath must be empty or an absolute pathname such as /PROFILE');
const out = path.resolve(root, process.env.OUTPUT_DIR || 'dist');
if (out !== path.join(root,'dist') && !out.startsWith(path.join(root,'.preview') + path.sep)) throw new Error('Output must be dist or inside .preview');
const url = value => `${base}${value}`;
async function versionedAsset(name) {
  const contents = await fs.readFile(path.join(root,'public',name));
  const version = createHash('sha256').update(contents).digest('hex').slice(0,12);
  return url(`/assets/${name}?v=${version}`);
}
const [styleUrl, proseUrl] = await Promise.all(['style.css','prose.js'].map(versionedAsset));
const published = await loadEntries(process.env.CONTENT_ROOT ? path.resolve(process.env.CONTENT_ROOT) : root, process.env.INCLUDE_EXAMPLES === undefined ? config.includeExamples : process.env.INCLUDE_EXAMPLES === 'true');
const entries = published.map(entry => ({...entry, title:displayTitle(entry)}));
const date = value => new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(value));
const time = value => value ? `<time datetime="${value}">${date(value)}</time>` : '<span>Undated</span>';
const archive = archiveUrl(url);
const permalink = entry => url(`/life/${entry.slug}/`);
const badge = entry => entry.demo ? '<span class="demo-tag">Example</span>' : '';
function layout(title, description, body, {isHome=false,script=''}={}) {
  const wordmark = esc(config.title).replace('&amp;', '<span>&amp;</span>');
  const mastheadLink = `<a class="masthead-link" href="${url('/life/')}">${wordmark}</a>`;
  const navigation = `<div class="section-links">
    <a href="${url('/life/articles/')}">Articles</a>
    <a href="${archive}">Archive</a>
    <a class="search-link" href="${archive}#search" aria-label="Search the notebook"><svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="7.5"/><path d="m15.4 15.4 6 6"/></svg></a>
  </div>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}${title === config.title ? '' : ` | ${esc(config.title)}`}</title><meta name="description" content="${esc(description)}"><meta name="theme-color" content="#faf9f5"><link rel="icon" href="${url('/work/xy.svg')}" type="image/svg+xml"><link rel="stylesheet" href="${styleUrl}"><script type="module" src="${proseUrl}"></script>${script ? `<script type="module" src="${url(`/assets/${script}`)}"></script>` : ''}</head>
<body><a class="skip" href="#main">Skip to content</a>
<header class="site-masthead site-shell">
  <div class="masthead-inner">
    ${isHome ? `<h1>${mastheadLink}</h1>` : mastheadLink}
    <div class="subject-links">${['film','music','opera'].map(subject=>subjectLink(subject,url)).join('')}</div>
    ${navigation}
  </div>
</header>
<main id="main" tabindex="-1" class="site-shell">${body}</main>
<footer class="site-footer site-shell"><span>${esc(config.owner || config.title)}</span><p>A notebook of film, music, and opera.</p>
<nav class="footer-links" aria-label="Personal sites">
  <a href="${url('/life/')}">Home</a>
  <a href="${url('/work/')}">Work <span aria-hidden="true">↗</span></a>
</nav></footer></body></html>`;
}

function feature(entry, main=false) {
  const language = entry.language || 'en';
  // The annual countdown ends with its first-place still. Only reuse art in the published post.
  const cover = main && entry.subject === 'film' && entry.coverageYear
    ? entry.body.match(/!\[[^\]\n]*\]\((\/assets\/annual-selection\/\d{4}-01\.(?:png|webp|jpe?g))\)/)?.[1]
    : null;
  const title = esc(entry.title);
  const headline = main && entry.coverageYear ? title.replace(/ of (\d{4})$/, ' <span>of $1</span>') : title;
  return `<article class="editorial${main?' lead-article':''}">
    ${cover ? `<img class="cover" src="${url(cover)}" alt="" fetchpriority="high">` : ''}
    <div class="feature-copy">
      <div class="article-meta">${subjectLink(entry.subject,url)}${badge(entry)}${time(entry.publicationDate)}</div>
      <h3 lang="${language}"><a href="${permalink(entry)}">${headline}</a></h3>
      ${entry.excerpt.trim() ? `<p class="excerpt" lang="${language}">${esc(entry.excerpt)}</p>` : ''}
      ${main ? '<svg class="read-arrow" aria-hidden="true" width="54" height="20" viewBox="0 0 54 20" fill="none" stroke="currentColor" stroke-width="1.45"><path d="M0 10h52m-9-9 9 9-9 9"/></svg>' : ''}
    </div>
  </article>`;
}
function row(entry) {
  return `<li class="log-row" data-slug="${esc(entry.slug)}"><div class="row-date">${time(entry.publicationDate)}</div><div class="row-main"><h3 lang="${entry.language||'en'}"><a href="${permalink(entry)}">${esc(entry.title)}</a></h3>${entry.excerpt.trim() ? `<p lang="${entry.language||'en'}">${esc(entry.excerpt)}</p>` : ''}</div><div class="row-meta">${subjectLink(entry.subject,url)}${badge(entry)}</div></li>`;
}
const examplesNotice = entries.some(e=>e.demo) ? '<aside class="example-notice"><span class="notice-marker" aria-hidden="true"></span><p>Sample notebook <span>These entries demonstrate the site. They are not personal viewing or listening history.</span></p></aside>' : '';
// Entries are already sorted by publication date. Give the newest annual its own slot.
const articles = entries.filter(e=>e.longform);
const lead = articles.find(e=>e.subject==='film' && e.coverageYear && e.featured) ?? articles[0];
const selected = articles.filter(e=>e!==lead && !e.coverageYear).slice(0,6);
const logs = entries.filter(e=>!e.longform && (e.excerpt.trim() || e.body.trim())).slice(0,config.recentLimit || 6);
const home = `${examplesNotice}
<section class="selected-section" aria-labelledby="selected-heading">
  <h2 class="visually-hidden" id="selected-heading">Articles</h2>
  ${lead ? feature(lead,true) : '<p class="quiet-empty">No articles selected yet. New writing will appear here.</p>'}
  ${selected.length ? `<div class="selected-articles">${selected.map(e=>feature(e)).join('')}</div>` : ''}
</section>
<section class="recent-section" aria-labelledby="recent-heading">
  <h2 id="recent-heading"><a href="${archive}">Recent log</a></h2>
  ${logs.length ? `<ul class="log-list">${logs.map(e=>row(e)).join('')}</ul>`:'<p class="quiet-empty">No records published yet.</p>'}
  <a class="archive-link" href="${archive}">Explore the complete archive <span aria-hidden="true">↗</span></a>
</section>${config.current?.text ? `<section class="current"><h2>Currently</h2><p>${esc(config.current.text)}</p></section>`:''}`;
const years = [...new Set(entries.filter(e=>e.publicationDate).map(e=>e.publicationDate.slice(0,4)))];
const radios = (name, values) => values.map(([value,label],i)=>`<label class="filter-option"><input type="radio" name="${name}" value="${value}" ${i===0?'checked':''}><span>${label}</span></label>`).join('');
const archiveBody = `<section class="page-intro"><h1>The archive</h1><p>Find a film, a recording, a performance, or a longer thought.</p></section>${examplesNotice}
<form id="archive-form" class="archive-form" hidden><div class="search"><label for="search">Search the notebook</label><div class="search-line"><input id="search" name="q" type="search" placeholder="Title, work, creator, or a few words"><button type="submit">Search</button></div></div><div class="filter-line"><fieldset><legend>Subject</legend><div class="filter-options">${radios('subject',[['','All'],...subjects.map(s=>[s,s])])}</div></fieldset><div class="year-filter"><label for="year">Publication year</label><select name="year" id="year"><option value="">All years</option>${years.map(y=>`<option value="${y}">${y}</option>`).join('')}</select></div></div></form>
<noscript><p class="example-notice">Search and filters need JavaScript. All published entries are listed below; every entry can be read without it.</p></noscript>
<div class="results-summary" role="status" aria-live="polite"><strong id="result-count">${entries.length} entries</strong><span id="active-filters">All subjects / All years</span><a id="reset" href="${archive}" hidden>Reset all</a></div>
<div id="archive-results">${years.map(y=>`<section class="archive-year" data-year-group="${y}"><h2>${y}</h2><ul class="log-list">${entries.filter(e=>e.publicationDate?.startsWith(y)).map(e=>row(e)).join('')}</ul></section>`).join('')}${entries.some(e=>!e.publicationDate)?`<section class="archive-year" data-year-group="undated"><h2>Undated</h2><ul class="log-list">${entries.filter(e=>!e.publicationDate).map(e=>row(e)).join('')}</ul></section>`:''}</div><div id="empty-state" class="empty-state" ${entries.length?'hidden':''}><h2>No entries found</h2><p>Try a shorter search or reset the filters to see all published entries.</p></div>
<script type="application/json" id="archive-data">${JSON.stringify(entries.map(({body,english,sourceUrl,importedAt,importNote,...entry})=>({...entry,...(english?{english:{title:english.title,excerpt:english.excerpt}}:{})}))).replace(/</g,'\\u003c')}</script>`;
await fs.rm(out,{recursive:true,force:true});
await fs.mkdir(path.join(out,'assets'),{recursive:true});
await fs.cp(path.join(root,'public'),out,{recursive:true});
for (const name of ['archive.js','archive-core.js','prose.js','style.css']) { await fs.rename(path.join(out,name),path.join(out,'assets',name)); }
async function write(route,html) { const folder = path.join(out,route); await fs.mkdir(folder,{recursive:true}); await fs.writeFile(path.join(folder,'index.html'),html); }
await write('life',layout(config.title,config.description,home,{isHome:true}));
await write('life/archive',layout('Archive','Browse film, music, and opera by subject, year, or search.',archiveBody,{script:'archive.js'}));
await write('life/articles',layout('Articles','Writing on film, music, and opera.',articleIndex(entries,'en',url)));
function legacyRedirect(route) { const target=esc(url(route)); return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0; url=${target}"><link rel="canonical" href="${target}"><title>Redirect | ${esc(config.title)}</title></head><body><a href="${target}">Continue reading</a></body></html>`; }
await write('life/articles/en',legacyRedirect('/life/articles/'));
for (const entry of entries) {
  const localized=entry.language==='zh-CN';
  await write(`life/${entry.slug}`,layout(entry.title,entry.excerpt,localizedEntry(entry,'en',entries,url)));
  if(localized && entry.longform) await write(`life/${entry.slug}/en`,legacyRedirect(`/life/${entry.slug}/`));
  for (const alias of entry.aliases || []) {
    await write(`life/${alias}`,legacyRedirect(`/life/${entry.slug}/`));
    if(localized && entry.longform) await write(`life/${alias}/en`,legacyRedirect(`/life/${entry.slug}/`));
  }
}
await fs.writeFile(path.join(out,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="0; url=${url('/life/')}"><title>${esc(config.title)}</title></head><body><a href="${url('/life/')}">Open Culture &amp; Life</a></body></html>`);
await fs.writeFile(path.join(out,'404.html'),layout('Page not found','This page could not be found.',`<section class="page-intro"><h1>Page not found</h1><p>This address may have changed. <a href="${archive}">Look in the archive</a> or <a href="${url('/life/')}">return home</a>.</p></section>`));
await fs.writeFile(path.join(out,'.nojekyll'),'');
await versionOutputImages(out, base);
console.log(`Built ${entries.length} published entries at ${out}; base path: ${base || '/'}`);
