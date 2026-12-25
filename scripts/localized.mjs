import {marked, Marked} from 'marked';
import {escape as esc, detailFields} from './content.mjs';
import {queryFor} from '../public/archive-core.js';

function isPerformance(entry) {
  return entry.subject === 'opera' || (entry.subject === 'music' && entry.medium !== 'recording');
}

function conductor(entry) {
  if (!isPerformance(entry)) return '';
  return String(entry.metadata?.Conductor ?? '').normalize().trim().replace(/\s+/g, ' ').toLowerCase();
}

function performanceTime(entry) {
  // Older logs use English dates. A multi-night entry belongs at its first performance.
  const dates = String(entry.metadata?.['Performance date'] ?? '').split('\n')
    .map(line => Date.parse(line.trim() + ' UTC')).filter(Number.isFinite);
  return dates.length ? Math.min(...dates) : null;
}

export function relatedEntries(entry, entries) {
  const name = conductor(entry);
  const related = entries.filter(e => e.slug !== entry.slug && (
    (name && name === conductor(e)) ||
    entry.related?.includes(e.slug) || e.related?.includes(entry.slug) ||
    entry.performanceIds?.some(id => e.performanceIds?.includes(id)) ||
    (!entry.performanceIds?.length && !e.performanceIds?.length &&
      entry.workIds?.some(id => e.workIds?.includes(id)))
  ));
  if (isPerformance(entry)) {
    const order = e => performanceTime(e) ?? (e.publicationDate ? Date.parse(e.publicationDate) : Infinity);
    related.sort((a, b) => order(a) - order(b) || a.slug.localeCompare(b.slug));
  }
  return related;
}

export const archiveUrl = (url, filters = {}) => url('/life/archive/') + queryFor(filters);

export function subjectLink(subject, url) {
  return `<a class="subject-link" href="${esc(archiveUrl(url, {subject}))}">${esc(subject)}</a>`;
}

// Use the original-language work name for legacy "OPERA | Director (year)" labels.
export function displayTitle(entry) {
  const work = entry.metadata?.Opera;
  if (entry.subject !== 'opera' || entry.longform || !work) return entry.title;
  const [name, credits] = entry.title.split(' | ', 2);
  if (!credits || name !== name.toUpperCase()) return entry.title;
  return work + entry.title.slice(name.length);
}

// The interface is English; language attributes describe the writing itself.
const view = entry => entry.english || entry;
const contentLanguage = entry => entry.english ? 'en' : entry.language || 'en';
const rankedFilm = /^## (No\. \d{1,2}) [·—] ([^\n]+)\n\n([^\n]+) · (\d{4})\n\n(!\[[^\n]+\]\(\/assets\/annual-selection\/\d{4}-\d{2}\.(?:jpe?g|png|webp)\))(?=\n|$)\n*/;
export function articleIndex(entries,lang,url) {
  const articles=entries.filter(e=>e.longform);
  return `<section class="page-intro article-index-intro"><div><h1>Articles</h1><p>Writing on film, music, and opera.</p></div></section>
  ${articles.length?`<p class="article-index-count">${articles.length} ${articles.length===1?'article':'articles'}</p><div class="article-index-list">${articles.map(entry=>`<article class="article-index-item"><div class="index-meta"><time datetime="${entry.publicationDate}">${entry.publicationDate}</time>${subjectLink(entry.subject,url)}</div><div lang="${contentLanguage(entry)}"><h2><a href="${url(`/life/${entry.slug}/`)}">${esc(view(entry).title)}</a></h2><p class="excerpt">${esc(view(entry).excerpt)}</p></div></article>`).join('')}</div>`:'<section class="quiet-empty"><p>No articles published yet.</p></section>'}
`;
}
export function localizedEntry(entry,lang,entries,url) {
  const article=entry.longform, content=view(entry), language=contentLanguage(entry);
  const title = esc(content.title);
  const heading = !article && ['opera','music'].includes(entry.subject)
    ? title.replace(/ \| (.+)$/, ' <span class="log-credits">$1</span>')
    : title;
  const date=value=>new Intl.DateTimeFormat('en-GB',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(value));
  const notes=new Map(), references=new Map();
  const source=content.body.replace(/^\[\^(\d+)\]:[ \t]+(.+)$/gm,(_,id,text)=>{notes.set(id,text);return '';});
  const markdown=new Marked();
  const imageTag=token=>{
    const href=token.href.startsWith('public/assets/')?'/'+token.href.slice('public/'.length):token.href;
    const src=href.startsWith('/')&&!href.startsWith('//')?url(href):href;
    return `<img src="${esc(src)}" alt="${esc(token.text.replace(/\[\^\d+\]/g,''))}" loading="lazy" decoding="async">`;
  };
  if(entry.subject==='film' && entry.coverageYear){
    markdown.use({extensions:[{
      name:'annualFilmCard',
      level:'block',
      tokenizer(src){
        const match=rankedFilm.exec(src);
        if(!match) return;
        const [raw,rank,title,director,year,imageSource]=match;
        const [image]=this.lexer.inlineTokens(imageSource);
        if(image?.type!=='image') return;
        return {type:'annualFilmCard',raw,rank,title:this.lexer.inlineTokens(title),director,year,image};
      },
      renderer(token){
        return `<figure class="annual-film-card">
          ${imageTag(token.image)}
          <figcaption>
            <h2><span class="annual-film-rank">${esc(token.rank)}</span> <span>${this.parser.parseInline(token.title)}</span></h2>
            <div class="annual-film-credits"><span>${esc(token.director)}</span><time datetime="${token.year}">${token.year}</time></div>
          </figcaption>
        </figure>\n`;
      }
    }]});
  }
  markdown.use({extensions:[{
    name:'footnote',level:'inline',
    start:src=>src.indexOf('[^'),
    tokenizer(src){const match=/^\[\^(\d+)\]/.exec(src);if(match&&notes.has(match[1]))return {type:'footnote',raw:match[0],id:match[1]};},
    renderer(token){
      const count=(references.get(token.id)||0)+1;
      references.set(token.id,count);
      return `<sup class="note-ref"><a id="note-ref-${token.id}-${count}" href="#note-${token.id}" role="doc-noteref" aria-label="Read note ${token.id}">${token.id}</a></sup>`;
    }
  }]});
  const renderer=new marked.Renderer();
  renderer.link=function(token){
    const noteLink=/^(?:\.\/)?([a-z0-9]+(?:-[a-z0-9]+)*)\.md([?#].*)?$/.exec(token.href);
    const target=noteLink && entries.find(e=>e.slug===noteLink[1]);
    const href=target?url(`/life/${target.slug}/`)+(noteLink[2]||''):token.href.startsWith('/')&&!token.href.startsWith('//')?url(token.href):token.href;
    return `<a href="${esc(href)}">${this.parser.parseInline(token.tokens)}</a>`;
  };
  renderer.image=function(token){return `<figure>${imageTag(token)}${token.title?`<figcaption>${markdown.parseInline(esc(token.title))}</figcaption>`:''}</figure>`;};
  markdown.use({renderer});
  let body=markdown.parse(source);
  if(references.size){
    const items=[...references].map(([id,count])=>`<li id="note-${id}" value="${id}" tabindex="-1"><p>${markdown.parseInline(notes.get(id))} <span class="note-returns">${Array.from({length:count},(_,i)=>`<a class="note-return" href="#note-ref-${id}-${i+1}" role="doc-backlink" aria-label="Return to note ${id} reference ${i+1}">↩${count>1?i+1:''}</a>`).join(' ')}</span></p></li>`).join('');
    body+=`<section class="article-notes" role="doc-endnotes" aria-labelledby="article-notes-title"><h2 id="article-notes-title">Notes</h2><ol>${items}</ol></section>`;
  }
  const metadata={Subject:entry.subject,...Object.fromEntries(detailFields(entry).map(key=>[key,entry.metadata?.[key] ?? ''])),Rating:entry.rating ?? ''};
  const hasDetails=Object.entries(metadata).some(([key,value])=>key!=='Subject' && value!=='');
  const detailValue=value=>String(value).split('\n').map(line=>/^\d{4}-\d{2}-\d{2}$/.test(line)?esc(date(line)):esc(line)).join('<br>');
  const details=Object.entries(metadata).map(([key,value])=>`<div class="detail-item"><dt>${esc(key)}:</dt><dd>${value === '' ? '<span class="detail-empty" aria-label="Not supplied">—</span>' : key === 'Rating' ? `<span class="rating" aria-label="${value} out of 5">${'★'.repeat(Math.floor(value))}${value % 1 ? '☆' : ''}${value === 0 ? '—' : ''}</span>` : detailValue(value)}</dd></div>`).join('');
  const creditNames={sourceLanguage:'Source language',translator:'Transcription / translation',originalAuthor:'Original author',sourceTitle:'Source title'};
  const related=relatedEntries(entry, entries);
  const relatedLinks=related.map(e=>{
    const time=isPerformance(entry) ? performanceTime(e) : null;
    const prefix=time == null ? '' : `<time datetime="${new Date(time).toISOString().slice(0,10)}">${date(time)}</time> · `;
    return `<li><a href="${url(`/life/${e.slug}/`)}" lang="${contentLanguage(e)}">${prefix}${esc(view(e).title)}</a></li>`;
  }).join('');
  const dateHtml=entry.publicationDate?`Published <time datetime="${entry.publicationDate}">${date(entry.publicationDate)}</time>`:'Publication date not supplied';
  return `<article class="entry localized-entry ${article?'':'log-entry'}"><header class="entry-header"><div class="entry-kind">${subjectLink(entry.subject,url)}</div><h1 lang="${language}">${heading}</h1><p class="publication">${dateHtml}</p></header>
  <div class="entry-layout${hasDetails?' has-details':''}"><aside class="entry-details"><h2>Details</h2><dl class="details-list">${details}</dl></aside><div class="prose" lang="${language}">${body}</div></div>
  ${related.length?`<section class="related"><h2>Related entries</h2><ul>${relatedLinks}</ul></section>`:''}
  ${entry.translation?`<section class="entry-credits"><h2>Credits</h2><dl>${Object.entries(entry.translation).filter(([key])=>key!=='sourceUrl').map(([k,v])=>`<dt>${esc(creditNames[k]||k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>`:''}
  <div class="entry-share" data-share-path="${esc(url(`/life/${entry.slug}/`))}" hidden><button type="button">Share</button><span role="status"></span></div>
  </article>`;
}
