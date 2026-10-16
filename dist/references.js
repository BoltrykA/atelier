// Supported licenses are explicit: an image URL alone never establishes reuse rights.
export const licenses = Object.freeze(Object.fromEntries([
  ['cc0', 'CC0 1.0', 'https://creativecommons.org/publicdomain/zero/1.0/', false],
  ['public-domain', 'Public Domain Mark 1.0', 'https://creativecommons.org/publicdomain/mark/1.0/', false],
  ...['2.0', '2.5', '3.0', '4.0'].flatMap(version => [
    [`cc-by-${version}`, `CC BY ${version}`, `https://creativecommons.org/licenses/by/${version}/`, false],
    [`cc-by-sa-${version}`, `CC BY-SA ${version}`, `https://creativecommons.org/licenses/by-sa/${version}/`, true],
  ]),
].map(([id, name, url, shareAlike]) => [id, {name, url, shareAlike}])));

export const REFERENCE_LIMIT = 200;
export const providerNames = Object.freeze({
  aic: 'Art Institute of Chicago', met: 'The Metropolitan Museum of Art',
  cleveland: 'Cleveland Museum of Art', commons: 'Wikimedia Commons',
});
const shortText = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const requiredText = (value, max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : '';

export function httpsUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export function licenseFromUrl(value) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.hostname !== 'creativecommons.org' || url.username || url.password || url.port) return null;
    const path = url.pathname.replace(/\/deed(?:\.[a-z-]+)?\/?$/i, '/').replace(/\/?$/, '/');
    return Object.keys(licenses).find(id => new URL(licenses[id].url).pathname === path) || null;
  } catch { return null; }
}

export function normalizeReference(value) {
  if (!value || typeof value !== 'object' || !/^(?:aic|met|cleveland|commons|custom)-[a-zA-Z0-9-]+$/.test(value.id)) return null;
  const license = Object.hasOwn(licenses, value.license) ? value.license : null;
  // Reject overlong attribution rather than silently cutting required credit information.
  const title = requiredText(value.title, 300), artist = requiredText(value.artist, 500), credit = requiredText(value.credit, 1500);
  const source = httpsUrl(value.source), image = httpsUrl(value.image);
  if (!license || !title || !artist || !credit || !source || !image) return null;
  const provider = value.id.split('-')[0];
  return {
    id: value.id, provider, title, artist, artistUrl: httpsUrl(value.artistUrl) || '',
    date: shortText(value.date, 100), image, source, license, credit,
    track: ['composition', 'values', 'character'].includes(value.track) ? value.track : 'composition',
    observation: shortText(value.observation, 2000), changes: shortText(value.changes, 1000),
  };
}

export function normalizeReferences(value) {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).map(normalizeReference).filter(reference => {
    if (!reference || seen.has(reference.id)) return false;
    seen.add(reference.id); return true;
  }).slice(0, REFERENCE_LIMIT);
}

export function attributionText(reference, displayNote = '') {
  const license = licenses[reference.license];
  return [reference.title, reference.artist, reference.artistUrl, reference.credit, reference.source,
    license ? `${license.name} — ${license.url}` : '', reference.changes, displayNote].filter(Boolean).join('\n');
}

// Only plain text leaves provider adapters. Treat HTML metadata as untrusted content.
export function metadataText(value) {
  const entities = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', copy: '©'};
  return String(value || '').replace(/<[^>]*>/g, ' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] !== '#') return entities[entity.toLowerCase()] || match;
    const point = entity[1].toLowerCase() === 'x' ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : '';
  }).replace(/\s+/g, ' ').trim();
}

export function commonsFileTitle(value) {
  const url = httpsUrl(value);
  if (!url) return null;
  const parsed = new URL(url);
  if (parsed.hostname !== 'commons.wikimedia.org' || parsed.port || !parsed.pathname.startsWith('/wiki/File:')) return null;
  try { return decodeURIComponent(parsed.pathname.slice('/wiki/'.length)).replaceAll('_', ' '); }
  catch { return null; }
}
