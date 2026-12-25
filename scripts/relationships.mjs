export function isPerformance(entry) {
  return entry.subject === 'opera' || (entry.subject === 'music' && entry.medium !== 'recording');
}

function conductor(entry) {
  if (!isPerformance(entry)) return '';
  return String(entry.metadata?.Conductor ?? '').normalize().trim().replace(/\s+/g, ' ').toLowerCase();
}

export function performanceTime(entry) {
  // Older logs use English dates. A multi-night entry belongs at its first performance.
  const dates = String(entry.metadata?.['Performance date'] ?? '').split('\n')
    .map(line => Date.parse(line.trim() + ' UTC')).filter(Number.isFinite);
  return dates.length ? Math.min(...dates) : null;
}

export function relatedEntries(entry, entries, includeSharedIds = true) {
  const name = conductor(entry);
  const related = entries.filter(e => e.slug !== entry.slug && (
    (name && name === conductor(e)) ||
    entry.related?.includes(e.slug) || e.related?.includes(entry.slug) ||
    (includeSharedIds && (entry.performanceIds?.some(id => e.performanceIds?.includes(id)) ||
    (!entry.performanceIds?.length && !e.performanceIds?.length &&
      entry.workIds?.some(id => e.workIds?.includes(id)))))
  ));
  if (isPerformance(entry)) {
    const order = e => performanceTime(e) ?? (e.publicationDate ? Date.parse(e.publicationDate) : Infinity);
    related.sort((a, b) => order(a) - order(b) || a.slug.localeCompare(b.slug));
  }
  return related;
}

export function pendingRelationships(entries) {
  const changes = new Map();
  for (const entry of entries.filter(isPerformance)) {
    const slugs = relatedEntries(entry, entries, false).map(e => e.slug);
    if (JSON.stringify(slugs) !== JSON.stringify(entry.related ?? [])) changes.set(entry.slug, slugs);
  }
  return changes;
}
