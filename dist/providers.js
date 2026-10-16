import {normalizeReference, licenseFromUrl, metadataText, httpsUrl, commonsFileTitle} from './references.js';

const imageOn = (url, hostname) => {
  const safe = httpsUrl(url);
  return safe && new URL(safe).hostname === hostname ? safe : null;
};
const base = (provider, record, extra) => normalizeReference({
  id: `${provider}-${record.id}`, track: 'composition', ...extra,
});

export function parseAic(record, iiif = 'https://www.artic.edu/iiif/2') {
  if (record?.is_public_domain !== true || !Number.isInteger(record.id) || record.id <= 0 || typeof record.image_id !== 'string' || !/^[a-zA-Z0-9-]+$/.test(record.image_id)) return null;
  if (iiif !== 'https://www.artic.edu/iiif/2') return null;
  return base('aic', record, {
    title: metadataText(record.title), artist: metadataText(record.artist_display),
    date: metadataText(record.date_display), image: `${iiif}/${record.image_id}/full/843,/0/default.jpg`,
    source: `https://www.artic.edu/artworks/${record.id}`, license: 'cc0',
    credit: metadataText(record.credit_line) || 'Art Institute of Chicago',
  });
}
export function parseMet(record) {
  if (record?.isPublicDomain !== true || !Number.isInteger(record.objectID) || record.objectID <= 0) return null;
  const image = imageOn(record.primaryImageSmall || record.primaryImage, 'images.metmuseum.org');
  if (!image) return null;
  return base('met', {id: record.objectID}, {
    title: metadataText(record.title), artist: metadataText(record.artistDisplayName) || metadataText(record.culture) || 'Unidentified artist',
    date: metadataText(record.objectDate), image,
    source: `https://www.metmuseum.org/art/collection/search/${record.objectID}`, license: 'cc0',
    credit: metadataText(record.creditLine) || 'The Metropolitan Museum of Art',
  });
}
export function parseCleveland(record) {
  if (record?.share_license_status !== 'CC0' || !Number.isInteger(record.id) || record.id <= 0 || typeof record.accession_number !== 'string' || !record.accession_number.trim()) return null;
  const image = imageOn(record.images?.web?.url, 'openaccess-cdn.clevelandart.org');
  if (!image) return null;
  return base('cleveland', record, {
    title: metadataText(record.title), artist: (Array.isArray(record.creators) ? record.creators : []).map(creator => metadataText(creator.description)).filter(Boolean).join('; ') || metadataText(Array.isArray(record.culture) ? record.culture.join(', ') : record.culture) || 'Unidentified artist',
    date: metadataText(record.creation_date), image,
    source: `https://www.clevelandart.org/art/${encodeURIComponent(record.accession_number)}`,
    license: 'cc0', credit: metadataText(record.creditline) || 'Cleveland Museum of Art',
  });
}
export function parseCommons(page) {
  const info = page?.imageinfo?.[0], metadata = info?.extmetadata;
  if (!metadata || !Number.isInteger(page.pageid) || page.pageid <= 0 || typeof page.title !== 'string' || !page.title.startsWith('File:')) return null;
  const license = licenseFromUrl(metadata.LicenseUrl?.value);
  // Additional restrictions may invalidate a simple CC attribution workflow.
  if (!license || metadata.Restrictions?.value?.trim()) return null;
  const image = imageOn(info.thumburl || info.url, 'upload.wikimedia.org');
  if (!image) return null;
  const artist = metadataText(metadata.Artist?.value);
  const creditFields = [metadata.Artist?.value, metadata.Attribution?.value, metadata.Credit?.value];
  const links = creditFields.flatMap(html => [...String(html || '').matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(match => {
    try {
      const url = new URL(metadataText(match[1]), 'https://commons.wikimedia.org');
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
    } catch { return ''; }
  })).filter(Boolean);
  const credit = [...[metadata.Attribution?.value, metadata.Credit?.value].map(metadataText).filter(Boolean), ...new Set(links)].join(' · ') || artist;
  const artistLink = /href\s*=\s*["']([^"']+)["']/i.exec(metadata.Artist?.value || '')?.[1];
  let artistUrl = '';
  try { artistUrl = httpsUrl(new URL(artistLink || '', 'https://commons.wikimedia.org').href) || ''; } catch { /* Optional author link. */ }
  return base('commons', {id: page.pageid}, {
    title: metadataText(metadata.ObjectName?.value) || page.title.slice(5).replaceAll('_', ' '),
    artist, artistUrl: artistLink ? artistUrl : '', date: metadataText(metadata.DateTimeOriginal?.value),
    image, source: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title).replaceAll('%3A', ':')}`,
    license, credit,
  });
}

async function request(url, fetcher) {
  const response = await fetcher(url, {signal: AbortSignal.timeout(15000), credentials: 'omit', referrerPolicy: 'no-referrer'});
  if (!response.ok) throw Error('provider-unavailable');
  return response.json();
}
const commonsQuery = parameters => 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
  action: 'query', format: 'json', formatversion: '2', origin: '*', prop: 'imageinfo',
  iiprop: 'url|extmetadata', iiurlwidth: '800', ...parameters,
});

export async function importCommons(url, fetcher = fetch) {
  const title = commonsFileTitle(url);
  if (!title) throw Error('invalid-commons-url');
  const response = await request(commonsQuery({titles: title}), fetcher);
  const reference = parseCommons(response.query?.pages?.[0]);
  if (!reference) throw Error('unsupported-rights');
  return reference;
}

export async function loadProvider(provider, {query = '', batch = 0, fetcher = fetch} = {}) {
  let records = [], rejected = 0, failed = 0;
  if (provider === 'aic') {
    const response = await request('https://api.artic.edu/api/v1/artworks/search?' + new URLSearchParams({
      'query[term][is_public_domain]': 'true', limit: '12', page: String(batch + 1),
      fields: 'id,title,artist_display,date_display,image_id,is_public_domain,credit_line',
    }), fetcher);
    records = (response.data || []).map(record => parseAic(record));
  } else if (provider === 'cleveland') {
    const response = await request('https://openaccess-api.clevelandart.org/api/artworks/?' + new URLSearchParams({
      cc0: '1', has_image: '1', limit: '12', skip: String(batch * 12),
    }), fetcher);
    records = (response.data || []).map(parseCleveland);
  } else if (provider === 'met') {
    // Bounded requests; never fetch the whole collection into the browser.
    const response = await request('https://collectionapi.metmuseum.org/public/collection/v1/search?' + new URLSearchParams({hasImages: 'true', q: query.trim() || 'painting'}), fetcher);
    const ids = (response.objectIDs || []).slice(batch * 8, batch * 8 + 8);
    const results = await Promise.allSettled(ids.map(id => request(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${Number(id)}`, fetcher)));
    for (const result of results) {
      if (result.status === 'fulfilled') records.push(parseMet(result.value));
      else failed++;
    }
  } else if (provider === 'commons') {
    const response = await request(commonsQuery({
      generator: 'search', gsrnamespace: '6', gsrlimit: '12', gsroffset: String(batch * 12),
      gsrsearch: `${query.trim() || 'digital painting'} filetype:bitmap`,
    }), fetcher);
    records = (response.query?.pages || []).sort((a, b) => a.index - b.index).map(parseCommons);
  } else throw Error('unknown-provider');
  rejected = records.filter(record => !record).length;
  return {references: records.filter(Boolean), rejected, failed};
}
