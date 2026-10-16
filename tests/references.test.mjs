import test from 'node:test';
import assert from 'node:assert/strict';
import {licenses, licenseFromUrl, normalizeReference, normalizeReferences, attributionText, commonsFileTitle} from '../dist/references.js';
import {parseAic, parseMet, parseCleveland, parseCommons, loadProvider, importCommons} from '../dist/providers.js';
import {defaults, normalize} from '../dist/domain.js';

const reference = () => ({id: 'custom-one', title: 'Digital study', artist: 'An Artist',
  source: 'https://example.com/art/study', image: 'https://example.com/study.jpg',
  artistUrl: 'https://example.com/artist', license: 'cc-by-4.0', credit: '© An Artist · CC BY 4.0',
  track: 'values', changes: 'Cropped by the artist', observation: 'Compare the light and dark shapes', date: '',
});
const commons = () => ({pageid: 123, title: 'File:Digital study.jpg', index: 1, imageinfo: [{
  thumburl: 'https://upload.wikimedia.org/thumb/study.jpg',
  extmetadata: {
    ObjectName: {value: 'Digital &amp; painted'}, Artist: {value: '<a href="https://example.com/artist">An &amp; Artist</a>'},
    LicenseUrl: {value: 'https://creativecommons.org/licenses/by-sa/4.0/'},
    Credit: {value: '<i>Own work</i>'}, Attribution: {value: 'Credit required by the artist'},
  },
}]});
const met = () => ({objectID: 45, isPublicDomain: true, title: 'A painting', artistDisplayName: 'An artist',
  primaryImageSmall: 'https://images.metmuseum.org/image.jpg', creditLine: 'Museum purchase', objectDate: '1900'});
const cleveland = () => ({id: 42, share_license_status: 'CC0', title: 'A drawing', accession_number: '1967.61',
  creators: [{description: 'An artist (American)'}], images: {web: {url: 'https://openaccess-cdn.clevelandart.org/image.jpg'}}, creditline: 'Gift of a collector'});
const jsonResponse = body => ({ok: true, json: async () => body});

test('reuse licenses are matched by canonical URL, never by a substring', () => {
  for (const [id, license] of Object.entries(licenses)) assert.equal(licenseFromUrl(license.url), id);
  assert.equal(licenseFromUrl('http://creativecommons.org/licenses/by/4.0/deed.fr'), 'cc-by-4.0');
  for (const url of ['https://creativecommons.org.evil.test/licenses/by/4.0/', 'https://example.com/?license=https://creativecommons.org/licenses/by/4.0/',
    'https://creativecommons.org/licenses/by-nc/4.0/', 'https://creativecommons.org/licenses/by-nd/4.0/',
    'javascript:alert(1)', 'https://user:pass@creativecommons.org/licenses/by/4.0/']) assert.equal(licenseFromUrl(url), null);
});

test('personal references require title, artist, credit, supported license and safe source/image URLs', () => {
  assert.ok(normalizeReference(reference()));
  for (const field of ['title', 'artist', 'credit', 'source', 'image', 'license']) assert.equal(normalizeReference({...reference(), [field]: ''}), null, field);
  for (const field of ['source', 'image']) {
    for (const url of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'http://example.com/art.jpg', 'https://user:pass@example.com/a']) {
      assert.equal(normalizeReference({...reference(), [field]: url}), null);
    }
  }
  assert.equal(normalizeReference({...reference(), license: 'all-rights-reserved'}), null);
  assert.equal(normalizeReference({...reference(), id: 'custom-1" onclick="alert(1)'}), null);
  assert.equal(normalizeReference({...reference(), artistUrl: 'javascript:alert(1)'}).artistUrl, '');
});

test('notebook backups retain credits and old version-1 backups still load', () => {
  const saved = {...defaults(), references: [normalizeReference(reference())]};
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(saved))), saved);
  const old = {...defaults()}; delete old.references;
  assert.deepEqual(normalize(old).references, []);
  const credit = attributionText(saved.references[0], 'Displayed at reduced size');
  for (const part of ['Digital study', 'An Artist', reference().source, reference().artistUrl, 'CC BY 4.0', licenses['cc-by-4.0'].url, reference().credit, reference().changes]) assert.ok(credit.includes(part), part);
  assert.equal(normalizeReferences([reference(), reference(), {...reference(), image: 'javascript:bad'}]).length, 1);
  assert.equal(normalizeReferences(Array.from({length: 205}, (_, i) => ({...reference(), id: `custom-${i}`}))).length, 200);
});

test('museum adapters reject non-public-domain, missing-image, or unrelated image-host records', () => {
  const aic = {id: 27992, title: 'Landscape', artist_display: 'Artist', is_public_domain: true, image_id: 'safe-id', credit_line: 'Gift'};
  assert.equal(parseAic(aic).license, 'cc0');
  assert.equal(parseAic({...aic, is_public_domain: false}), null);
  assert.equal(parseAic({...aic, image_id: '../escape'}), null);
  assert.equal(parseAic({...aic, image_id: undefined}), null);
  assert.equal(parseMet(met()).credit, 'Museum purchase');
  assert.equal(parseMet({...met(), isPublicDomain: false}), null);
  assert.equal(parseMet({...met(), primaryImageSmall: 'https://example.com/image.jpg'}), null);
  assert.equal(parseCleveland(cleveland()).license, 'cc0');
  assert.equal(parseCleveland({...cleveland(), share_license_status: 'Copyright'}), null);
  assert.equal(parseCleveland({...cleveland(), images: {}}), null);
  assert.equal(parseCleveland({...cleveland(), accession_number: undefined}), null);
});

test('Commons retains attribution and author links as text, and rejects unsupported rights', () => {
  const result = parseCommons(commons());
  assert.equal(result.license, 'cc-by-sa-4.0');
  assert.equal(result.artist, 'An & Artist');
  assert.equal(result.artistUrl, 'https://example.com/artist');
  assert.equal(result.title, 'Digital & painted');
  assert.ok(result.credit.startsWith('Credit required by the artist · Own work'));
  assert.ok(result.credit.includes('https://example.com/artist'));
  assert.equal(normalizeReference({...reference(), credit: 'c'.repeat(1501)}), null);
  const noArtist = commons(); delete noArtist.imageinfo[0].extmetadata.Artist;
  assert.equal(parseCommons(noArtist), null);
  const restricted = commons(); restricted.imageinfo[0].extmetadata.Restrictions = {value: 'personality rights'};
  assert.equal(parseCommons(restricted), null);
  for (const url of ['https://creativecommons.org/licenses/by-nc/4.0/', '', 'https://example.com/CC-BY']) {
    const item = commons(); item.imageinfo[0].extmetadata.LicenseUrl.value = url;
    assert.equal(parseCommons(item), null);
  }
});

test('collection loaders bound requests, skip unsupported records, and report partial failures', async () => {
  let requests = 0;
  const result = await loadProvider('met', {fetcher: async url => {
    requests++;
    if (url.includes('/search?')) return jsonResponse({objectIDs: Array.from({length: 100}, (_, i) => i + 1)});
    const id = Number(url.split('/').at(-1));
    if (id === 1) throw Error('network');
    return jsonResponse({...met(), objectID: id, isPublicDomain: id !== 2});
  }});
  assert.equal(requests, 9);
  assert.equal(result.references.length, 6);
  assert.equal(result.failed, 1);
  assert.equal(result.rejected, 1);
  const cma = await loadProvider('cleveland', {batch: 2, fetcher: async url => {
    assert.ok(url.includes('skip=24')); assert.ok(url.includes('cc0=1'));
    return jsonResponse({data: [cleveland(), {...cleveland(), share_license_status: 'Copyright'}]});
  }});
  assert.equal(cma.references.length, 1); assert.equal(cma.rejected, 1);
  const aic = await loadProvider('aic', {fetcher: async url => {
    assert.ok(url.startsWith('https://api.artic.edu/api/v1/artworks/search?'));
    return jsonResponse({data: [{id: 1, title: 'Study', artist_display: 'Artist', image_id: 'safe', is_public_domain: true}]});
  }});
  assert.equal(aic.references.length, 1);
});

test('Commons imports read only file pages and enforce the image license', async () => {
  const pageUrl = 'https://commons.wikimedia.org/wiki/File:Digital_study.jpg';
  assert.equal(commonsFileTitle(pageUrl), 'File:Digital study.jpg');
  for (const url of ['https://example.com/wiki/File:Digital.jpg', 'https://commons.wikimedia.org/wiki/Category:Art', 'https://commons.wikimedia.org.evil.test/wiki/File:A.jpg']) assert.equal(commonsFileTitle(url), null);
  const imported = await importCommons(pageUrl, async url => {
    assert.ok(url.includes('origin=*')); assert.ok(url.includes('iiprop=url%7Cextmetadata'));
    return jsonResponse({query: {pages: [commons()]}});
  });
  assert.equal(imported.id, 'commons-123');
  await assert.rejects(importCommons('https://example.com/x'), /invalid-commons-url/);
  await assert.rejects(importCommons(pageUrl, async () => jsonResponse({query: {pages: [{missing: true}]}})), /unsupported-rights/);
  await assert.rejects(loadProvider('commons', {fetcher: async () => ({ok: false})}), /provider-unavailable/);
});
