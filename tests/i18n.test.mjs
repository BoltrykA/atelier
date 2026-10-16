import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogs, languages, createTranslator, normalizeLocale, readLocale, LANGUAGE_KEY, weekdayNames} from '../dist/i18n.js';
import {localizedData, localizeMuseumArtwork} from '../dist/data.js';
import {defaults, normalize} from '../dist/domain.js';

const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();

test('all supported catalogs cover the English messages and retain interpolation parameters', () => {
  const keys = Object.keys(catalogs.en).sort();
  for (const locale of Object.keys(languages)) {
    assert.deepEqual(Object.keys(catalogs[locale]).sort(), keys, locale);
    for (const key of keys) {
      const message = catalogs[locale][key];
      assert.equal(typeof message, 'string', `${locale}: ${key}`);
      assert.ok(message.trim(), `${locale}: ${key}`);
      assert.deepEqual(placeholders(message), placeholders(catalogs.en[key]), `${locale}: ${key}`);
    }
  }
});

test('English is the default and invalid or inaccessible saved preferences are safe', () => {
  assert.equal(normalizeLocale('fr-CA'), 'fr');
  assert.equal(normalizeLocale('PT_br'), 'pt');
  for (const value of [null, undefined, '', 'ja', '__proto__', {}, 10]) assert.equal(normalizeLocale(value), 'en');
  assert.equal(readLocale({getItem(key) { assert.equal(key, LANGUAGE_KEY); return 'de'; }}), 'de');
  assert.equal(readLocale({getItem() { return null; }}), 'en');
  assert.equal(readLocale({getItem() { throw new Error('blocked'); }}), 'en');
  assert.equal(readLocale(undefined), 'en');
  assert.equal(createTranslator('unsupported')('app.language'), 'Language');
});

test('plural rules use complete messages for zero, one and multiple items', () => {
  const english = createTranslator('en'), french = createTranslator('fr'), german = createTranslator('de');
  assert.equal(english('common.sessions', {count: 0}), '0 sessions');
  assert.equal(english('common.sessions', {count: 1}), '1 session');
  assert.equal(french('common.sessions', {count: 0}), '0 séance');
  assert.equal(french('common.sessions', {count: 2}), '2 séances');
  assert.equal(german('common.sessions', {count: 2}), '2 Sitzungen');
  assert.equal(english('session.active', {title: '{count} <my own study>'}), 'A session is in progress: {count} <my own study>');
  // Interpolated data is not recursively interpreted as another translation.
});

test('a missing translation falls back to English and unknown keys stay visible', () => {
  const saved = catalogs.fr['app.language'];
  try {
    delete catalogs.fr['app.language'];
    assert.equal(createTranslator('fr')('app.language'), 'Language');
    assert.equal(createTranslator('fr')('unknown.message'), 'unknown.message');
    assert.equal(createTranslator('fr')('__proto__'), '__proto__');
  } finally { catalogs.fr['app.language'] = saved; }
});

test('localized content preserves exercise and reference identities across languages', () => {
  const english = localizedData(createTranslator('en'));
  const ids = content => Object.entries(content.tracks).map(([id, track]) => [id, track.lessons.map(lesson => lesson.id)]);
  for (const locale of Object.keys(languages)) {
    const content = localizedData(createTranslator(locale));
    assert.deepEqual(ids(content), ids(english));
    assert.deepEqual(content.artworks.map(art => [art.id, art.track, art.image]), english.artworks.map(art => [art.id, art.track, art.image]));
    for (const track of Object.values(content.tracks)) {
      for (const lesson of track.lessons) {
        for (const field of ['title', 'description', 'criterion', 'tip']) {
          assert.ok(lesson[field].length > 10, `${locale}: ${lesson.id}.${field}`);
          assert.ok(!lesson[field].startsWith('lesson.'), `${locale}: ${lesson.id}.${field}`);
        }
      }
    }
    assert.equal(weekdayNames(locale).length, 7);
  }
  assert.notEqual(localizedData(createTranslator('fr')).tracks.values.name, english.tracks.values.name);
});

test('existing French notebooks and provider metadata are never machine-translated', () => {
  const backup = {...defaults(), goal: 'Donner de la profondeur à mes paysages', favorites: ['landscape'],
    routine: {...defaults().routine, cue: 'Après le dîner'},
    sessions: [{id: 'old-study', title: 'Mon étude', note: 'Mes ombres', next: 'Un nouveau trait', date: '2026-10-13', minutes: 15, track: 'composition', exercise: 'comp-masses', image: ''}],
  };
  const restored = normalize(backup);
  assert.deepEqual(restored, backup);
  for (const locale of Object.keys(languages)) {
    const content = localizedData(createTranslator(locale));
    assert.ok(content.tracks.composition.lessons.some(lesson => lesson.id === restored.sessions[0].exercise));
    assert.ok(content.artworks.some(artwork => artwork.id === restored.favorites[0]));
  }
  const provider = {museumId: 27992, title: 'A Sunday on La Grande Jatte', artist: 'Georges Seurat', date: '1884–86', source: 'https://www.artic.edu/artworks/27992'};
  const localized = localizeMuseumArtwork(provider, createTranslator('es'));
  for (const field of ['title', 'artist', 'date', 'source']) assert.equal(localized[field], provider[field]);
  assert.equal(localized.style, 'Posimpresionismo');
});
