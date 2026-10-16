import {KEY, defaults, normalize, saveState, dateKey, validDate, weekStats, elapsed} from './domain.js';
import {localizedData} from './data.js';
import {licenses, providerNames, REFERENCE_LIMIT, normalizeReference, attributionText, httpsUrl} from './references.js';
import {loadProvider, importCommons} from './providers.js';
import {LANGUAGE_KEY, languages, readLocale, normalizeLocale, createTranslator, weekdayNames} from './i18n.js';

const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character]));
let storage;
try { storage = window.localStorage; } catch { /* Storage can be blocked by browser policy. */ }
let locale = readLocale(storage);
let t = createTranslator(locale);
const msg = (key, parameters) => esc(t(key, parameters));
const number = value => new Intl.NumberFormat(locale, {maximumFractionDigits: 1}).format(value);
let {tracks, artworks} = localizedData(t);
const artworkList = () => [...artworks, ...state.references.map(reference => ({
  ...reference, skill: tracks[reference.track].name, style: providerNames[reference.provider] || t('refs.personal'),
  observation: reference.observation || t('art.practiceText'),
}))];
const paths={home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',gallery:'M4 4h16v16H4Zm0 11 5-5 5 5 3-3 3 3M15 8h.01',book:'M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3ZM12 6v16',notebook:'M6 3h14v18H6ZM3 7h6M3 12h6M3 17h6M11 7h5M11 11h5',calendar:'M4 5h16v16H4ZM4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01',arrow:'M5 12h14m-5-5 5 5-5 5',clock:'M12 8v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',bookmark:'M6 3h12v18l-6-4-6 4Z',leaf:'M5 19c-4-13 12-8 15-16 2 14-6 18-13 14m-2 4L16 10',check:'m5 12 4 4L19 6',play:'m8 5 11 7-11 7Z'};
const icon=n=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]||paths.arrow}"/></svg>`;
const nav = [
  ['home', 'nav.home', 'home'], ['gallery', 'nav.gallery', 'gallery'],
  ['paths', 'nav.tracks', 'book'], ['notebook', 'nav.notebook', 'notebook'],
  ['routine', 'nav.routine', 'calendar'],
];
// Keep existing shared links usable after the English route migration.
const legacyRoutes = {atelier: 'home', galerie: 'gallery', parcours: 'paths', carnet: 'notebook'};
let state = defaults(), storageWarning = false;
try {
  const raw = storage.getItem(KEY);
  if (raw) state = normalize(JSON.parse(raw));
} catch { storageWarning = true; }
let active = null, timerInterval = null, finishDraft = null;
let gallerySearch = '', galleryFilter = 'all', gallerySaved = false, gallerySource = 'all', collectionSearch = '';
const loadingProviders = new Set(), providerBatches = new Map(), providerReports = new Map();
let galleryGeneration = 0;
let toastTimer = null;
let modalRenderer = null, pendingImport = null;

function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  $('#toast').hidden = false;
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 5500);
}
function commit(change) {
  const next = structuredClone(state);
  change(next);
  try { saveState(storage, next); }
  catch { toast(t('error.storage')); return false; }
  state = next;
  return true;
}
function page() {
  const hash = location.hash.slice(1).split('/')[0];
  const route = legacyRoutes[hash] || hash;
  return nav.some(([id]) => id === route) ? route : 'home';
}
function completed(track) {
  return new Set(state.sessions.filter(session => session.track === track && session.exercise).map(session => session.exercise)).size;
}
function nextLesson(track = state.track) {
  const done = new Set(state.sessions.filter(session => session.track === track).map(session => session.exercise));
  return tracks[track].lessons.find(lesson => !done.has(lesson.id)) || tracks[track].lessons[0];
}
function freeLesson() {
  return {id: '', ...Object.fromEntries(['title', 'description', 'criterion', 'tip'].map(field => [field, t(`free.${field}`)]))};
}
function activeLesson() {
  return tracks[active?.track]?.lessons.find(lesson => lesson.id === active.exercise) || freeLesson();
}
function intro(eyebrow, title, subtitle, action = '') {
  return `<div class="page-intro"><div><span class="eyebrow">${esc(eyebrow)}</span><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
}
function dateLabel(key) {
  return new Date(key + 'T12:00:00').toLocaleDateString(locale, {day: 'numeric', month: 'long', year: 'numeric'});
}
function localizeShell() {
  document.documentElement.lang = locale;
  document.title = t('app.title');
  document.querySelector('meta[name="description"]').content = t('app.description');
  document.querySelectorAll('[data-i18n]').forEach(element => { element.textContent = t(element.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach(element => { element.setAttribute('aria-label', t(element.dataset.i18nLabel)); });
  $('#language-select').value = locale;
}
function switchLanguage(value) {
  const next = normalizeLocale(value);
  if (next === locale) return;
  const mainFields = captureFields($('#main'));
  const focusedId = document.activeElement?.id;
  locale = next;
  t = createTranslator(locale);
  ({tracks, artworks} = localizedData(t));
  let saved = true;
  try { storage.setItem(LANGUAGE_KEY, locale); } catch { saved = false; }
  localizeShell();
  render();
  restoreFields($('#main'), mainFields);
  refreshModal();
  if ($('#settings-language')) $('#settings-language').value = locale;
  if (focusedId) document.getElementById(focusedId)?.focus();
  // Dismiss stale messages rather than displaying a notification in the previous language.
  clearTimeout(toastTimer);
  $('#toast').hidden = true;
  if (!saved) toast(t('error.languageStorage'));
}
function artCard(artwork) {
  const saved = state.favorites.includes(artwork.id);
  return `<article class="art-card"><div class="art-media">
    <button class="art-open" data-action="art" data-id="${esc(artwork.id)}" aria-label="${msg('art.view', {title: artwork.title})}"><img src="${esc(artwork.image)}" alt="${esc(artwork.title)}" loading="lazy" referrerpolicy="no-referrer"></button>
    <button class="bookmark ${saved ? 'saved' : ''}" data-action="favorite" data-id="${esc(artwork.id)}" aria-label="${msg(saved ? 'art.removeLabel' : 'art.saveLabel', {title: artwork.title})}" aria-pressed="${saved}">${icon('bookmark')}</button>
    </div><h3>${esc(artwork.title)}</h3><p class="artist">${esc(artwork.artist)}</p><span class="tag">${esc(artwork.skill)}</span><span class="tag">${artwork.source ? esc(providerNames[artwork.provider] || t('refs.personal')) : msg('art.original')}</span>${artwork.source ? creditBlock(artwork, true) : ''}</article>`;
}
function week() {
  const today = new Date(), start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const done = new Set(state.sessions.map(session => session.date));
  const weekdays = weekdayNames(locale, 'narrow');
  return `<div class="week">${Array.from({length: 7}, (_, i) => {
    const date = new Date(start);
    date.setDate(date.getDate() + i);
    const key = dateKey(date);
    return `<div class="week-day"><span class="label">${esc(weekdays[date.getDay()])}</span><span class="day-circle ${done.has(key) ? 'done' : ''} ${key === dateKey() ? 'today' : ''}" title="${esc(dateLabel(key))}${done.has(key) ? ' · ' + msg('session.recorded') : ''}">${done.has(key) ? '✓' : number(date.getDate())}</span></div>`;
  }).join('')}</div>`;
}
function render() {
  const current = page();
  $('#page-name').textContent = t(nav.find(([id]) => id === current)[1]);
  $('#navigation').innerHTML = nav.map(([id, key, image]) => `<a href="#${id}" class="${current === id ? 'active' : ''}" ${current === id ? 'aria-current="page"' : ''} title="${msg(key)}">${icon(image)}<span>${msg(key)}</span></a>`).join('');
  const banner = active ? `<div class="active-banner"><span>${msg('session.active', {title: activeLesson().title})}</span><button class="text-link" data-action="resume">${msg('common.resume')} ${icon('arrow')}</button></div>` : '';
  $('#main').innerHTML = banner + ({home, gallery, paths: trackPage, notebook, routine}[current])();
}
function home() {
  const lesson = nextLesson(), track = tracks[state.track], stats = weekStats(state.sessions), done = Math.min(completed(state.track), 4);
  return intro(t('home.welcome'), t(state.sessions.length ? 'home.return' : 'home.first'), t('home.subtitle'),
    `<span class="date-chip">${esc(new Date().toLocaleDateString(locale, {weekday: 'long', day: 'numeric', month: 'long'}))}</span>`) + `
    <section class="hero"><div class="hero-copy"><span class="pill">${icon('leaf')} ${msg('home.today')}</span><h2>${esc(lesson.title)}</h2><p>${esc(lesson.description)}</p>
    <div class="hero-meta"><span>${icon('clock')}${msg('common.minutes', {count: number(state.minutes)})}</span><span>${icon('book')}${esc(track.name)}</span></div>
    <button class="btn primary" data-action="start">${msg('home.start')} ${icon('arrow')}</button></div><div class="hero-image"><img src="${track.image}" alt="${esc(track.subtitle)}"><span class="image-caption">${msg('home.illustration')}</span></div></section>
    <div class="practice-bar"><span>${msg('home.available')}</span><div class="segments" role="group" aria-label="${msg('home.duration')}">${[5, 15, 30].map(minutes => `<button class="${state.minutes === minutes ? 'selected' : ''}" data-action="duration" data-minutes="${minutes}" aria-pressed="${state.minutes === minutes}">${number(minutes)} min</button>`).join('')}</div><button class="text-link free-practice" data-action="free">${msg('home.free')} ${icon('arrow')}</button></div>
    <div class="dashboard-row"><section class="panel"><div class="panel-head"><h3>${msg('home.goal')}</h3><button class="text-link" data-action="goal">${msg('common.edit')} ${icon('arrow')}</button></div><span class="eyebrow">${esc(track.name)}</span><p class="goal-text">${esc(state.goal || t('default.goal'))}</p>
    <div class="progress-line"><span style="width:${done * 25}%"></span></div><div class="stats-line"><span>${msg('common.progress', {count: done})}</span><a href="#paths" class="text-link">${msg('home.viewPath')}</a></div></section>
    <section class="panel"><div class="panel-head"><h3>${msg('home.week')}</h3><span class="eyebrow">${msg('common.sessions', {count: stats.sessions})}</span></div>${week()}<div class="stats-line"><span>${msg('home.practice', {count: number(stats.minutes)})}</span><span>${msg('home.noCatchup')}</span></div></section></div>
    <section><div class="section-head"><div><h2>${msg('home.references')}</h2><p>${msg('home.referenceSubtitle')}</p></div><a class="text-link" href="#gallery">${msg('home.explore')} ${icon('arrow')}</a></div><div class="art-grid">${artworks.map(artCard).join('')}</div></section>
    <aside class="science-note">${icon('leaf')}<div><h3>${msg('home.habitTitle')}</h3><p>${msg('home.habitText')}</p></div><button class="text-link" data-action="sources">${msg('home.readSource')} ${icon('arrow')}</button></aside>`;
}
function gallery() {
  return intro(t('gallery.eyebrow'), t('gallery.title'), t('gallery.subtitle'),
    `<button class="btn primary small" data-action="add-reference">${msg('refs.add')}</button>`) + `
    <section class="collection-panel"><h2>${msg('refs.discover')}</h2><p>${msg('refs.discoverText')}</p>
    <div class="form-field"><label for="collection-search">${msg('refs.search')}</label><input id="collection-search" type="search" maxlength="120" value="${esc(collectionSearch)}" placeholder="${msg('refs.searchHint')}"></div>
    <div class="collection-grid">${Object.entries(providerNames).map(([id, name]) => `<div class="collection-card"><h3>${esc(name)}</h3><span class="tag">${id === 'commons' ? 'CC BY / CC BY-SA / CC0 / PDM' : 'CC0'}</span><button class="btn secondary small" data-action="load-provider" data-id="${id}" ${loadingProviders.has(id) ? 'disabled' : ''}>${msg(loadingProviders.has(id) ? 'gallery.loading' : [...providerBatches.keys()].some(key => key.startsWith(id + ':')) ? 'refs.more' : 'refs.load')}</button><p class="collection-status" role="status">${providerReports.has(id) ? msg(providerReports.get(id).key, providerReports.get(id).parameters) : ''}</p></div>`).join('')}</div></section>
    <div class="filter-bar"><label class="visually-hidden" for="gallery-search">${msg('gallery.searchLabel')}</label><input class="search-input" id="gallery-search" type="search" placeholder="${msg('gallery.placeholder')}" value="${esc(gallerySearch)}">
    <label class="visually-hidden" for="gallery-filter">${msg('common.skill')}</label><select id="gallery-filter"><option value="all">${msg('gallery.allSkills')}</option>${Object.entries(tracks).map(([id, track]) => `<option value="${id}" ${galleryFilter === id ? 'selected' : ''}>${esc(track.name)}</option>`).join('')}</select>
    <label class="visually-hidden" for="gallery-source">${msg('refs.sourceFilter')}</label><select id="gallery-source"><option value="all">${msg('refs.allSources')}</option>${[['original', t('art.original')], ...Object.entries(providerNames), ['custom', t('refs.personal')]].map(([id, name]) => `<option value="${id}" ${gallerySource === id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select>
    <button class="btn secondary small" data-action="saved-filter" aria-pressed="${gallerySaved}">${icon('bookmark')}${msg(gallerySaved ? 'gallery.myReferences' : 'gallery.saved')}</button></div><div id="gallery-results">${galleryResults()}</div><p class="gallery-note">${msg('refs.privacy')}</p>`;
}
function galleryResults() {
  const query = gallerySearch.toLocaleLowerCase(locale);
  const filtered = artworkList().filter(artwork => (galleryFilter === 'all' || artwork.track === galleryFilter)
    && (gallerySource === 'all' || (artwork.provider || 'original') === gallerySource)
    && (!gallerySaved || state.favorites.includes(artwork.id))
    && `${artwork.title} ${artwork.artist} ${artwork.style} ${artwork.skill} ${artwork.credit || ''}`.toLocaleLowerCase(locale).includes(query));
  return filtered.length ? `<div class="art-grid">${filtered.map(artCard).join('')}</div><p class="small-copy muted" style="margin-top:22px">${msg('gallery.results', {count: filtered.length})}</p>`
    : `<div class="empty"><h2>${msg(gallerySaved ? 'gallery.emptySaved' : 'gallery.empty')}</h2><p>${msg(gallerySaved ? 'gallery.saveHint' : 'gallery.searchHint')}</p><button class="btn secondary" data-action="clear-filters">${msg('gallery.reset')}</button></div>`;
}
function trackPage() {
  return intro(t('tracks.eyebrow'), t('tracks.title'), t('tracks.subtitle')) + `<div class="track-grid">${Object.entries(tracks).map(([id, track]) => {
    const done = Math.min(completed(id), 4);
    return `<article class="track-card"><img src="${track.image}" alt=""><div class="track-copy"><span class="eyebrow">${msg('tracks.explorations')}</span><h2>${esc(track.name)}</h2><p>${esc(track.subtitle)}</p>${track.skills.map(skill => `<span class="tag">${esc(skill)}</span>`).join('')}<div class="progress-line" style="margin-top:20px"><span style="width:${done * 25}%"></span></div><span class="small-copy muted">${msg('common.progress', {count: done})}</span><button class="btn ${id === state.track ? 'primary' : 'secondary'}" data-action="track" data-id="${id}">${msg(id === state.track ? 'tracks.continue' : 'tracks.discover')} ${icon('arrow')}</button></div></article>`;
  }).join('')}</div><aside class="science-note">${icon('leaf')}<div><h3>${msg('tracks.enjoy')}</h3><p>${msg('tracks.enjoyText')}</p></div></aside>`;
}
function notebook() {
  const stats = weekStats(state.sessions);
  return intro(t('notebook.eyebrow'), t('notebook.title'), t('notebook.stats', {count: state.sessions.length, minutes: number(stats.minutes)}), `<button class="btn primary small" data-action="new-entry">${msg('notebook.add')} ${icon('arrow')}</button>`) + (state.sessions.length ? `
    <div class="section-head"><p class="small-copy muted">${msg('notebook.incomplete')}</p><button class="text-link" data-action="compare">${msg('notebook.compare')} ${icon('arrow')}</button></div>
    <div class="notebook-grid">${[...state.sessions].reverse().map(session => `<article class="entry">${session.image ? `<img src="${esc(session.image)}" alt="${msg('notebook.studyImage', {title: session.title})}" loading="lazy">` : ''}<span class="eyebrow">${esc(dateLabel(session.date))}</span><h3>${esc(session.title)}</h3><span class="tag">${esc(tracks[session.track]?.name || t('common.free'))}</span><span class="tag">${number(session.minutes)} min</span>${session.note ? `<p>${esc(session.note)}</p>` : ''}${session.next ? `<p><strong>${msg('notebook.next')}</strong> ${esc(session.next)}</p>` : ''}<div class="entry-bottom"><button class="text-link" data-action="edit-entry" data-id="${session.id}">${msg('common.edit')}</button><button class="delete" data-action="delete-entry" data-id="${session.id}">${msg('common.delete')}</button></div></article>`).join('')}</div>`
    : `<div class="empty"><h2>${msg('notebook.empty')}</h2><p>${msg('notebook.emptyText')}</p><button class="btn secondary" data-action="start">${msg('notebook.first')} ${icon('arrow')}</button></div>`) + `<p class="gallery-note">${msg('notebook.local')}</p>`;
}
function routine() {
  const routine = state.routine, weekdays = weekdayNames(locale), fullDays = weekdayNames(locale, 'long');
  const days = new Intl.ListFormat(locale, {style: 'long', type: 'conjunction'}).format(routine.days.map(day => fullDays[day]));
  const time = new Date(`2026-01-04T${routine.time}:00`).toLocaleTimeString(locale, {hour: 'numeric', minute: '2-digit'});
  return intro(t('routine.eyebrow'), t('routine.title'), t('routine.subtitle')) + `
    <div class="routine-layout"><form class="panel" id="routine-form"><h2>${msg('routine.appointments')}</h2><p class="muted small-copy" style="margin-top:10px">${msg('routine.days')}</p>
    <div class="day-options">${weekdays.map((day, i) => `<label><input type="checkbox" name="days" value="${i}" ${routine.days.includes(i) ? 'checked' : ''}>${esc(day)}</label>`).join('')}</div>
    <div class="form-field"><label for="routine-time">${msg('routine.time')}</label><input id="routine-time" name="time" type="time" value="${routine.time}" required></div>
    <div class="form-field"><label for="routine-cue">${msg('routine.cue')}</label><input id="routine-cue" name="cue" maxlength="160" value="${esc(routine.cue)}" placeholder="${msg('routine.placeholder')}"></div>
    <div class="form-field"><label for="routine-target">${msg('routine.intention')}</label><select id="routine-target" name="target">${[1, 2, 3, 4, 5, 6, 7].map(count => `<option value="${count}" ${routine.target === count ? 'selected' : ''}>${msg('common.sessions', {count})}</option>`).join('')}</select><small>${msg('routine.noDebt')}</small></div>
    <button class="btn primary" type="submit">${msg('routine.save')} ${icon('check')}</button></form>
    <aside class="panel"><span class="eyebrow">${msg('routine.me')}</span><p class="routine-preview">${msg('routine.preview', {cue: routine.cue || t('default.cue'), minutes: number(state.minutes)})}</p>
    <p class="muted" style="font-size:12px;margin-bottom:20px">${routine.days.length ? msg('routine.scheduled', {days, time}) : msg('routine.noDays')}</p>
    <button class="btn secondary" data-action="calendar" ${routine.days.length ? '' : 'disabled'}>${icon('calendar')} ${msg('routine.calendar')}</button><p class="small-copy muted" style="margin-top:13px">${msg('routine.calendarHint')}</p>
    <div class="modal-section"><h3>${msg('routine.restartTitle')}</h3><p class="muted" style="font-size:12px;margin:10px 0 17px">${msg('routine.restartText')}</p><button class="text-link" data-action="restart">${msg('routine.restart')} ${icon('arrow')}</button></div></aside></div>`;
}

function captureFields(root) {
  return [...root.querySelectorAll('input, textarea, select')].map(element => ({
    id: element.id, name: element.name, type: element.type,
    value: element.value, checked: element.checked, element,
  }));
}
function restoreFields(root, fields) {
  for (const saved of fields) {
    const element = [...root.querySelectorAll('input, textarea, select')].find(candidate => saved.id
      ? candidate.id === saved.id
      : candidate.name === saved.name && (saved.type !== 'checkbox' || candidate.value === saved.value));
    if (!element) continue;
    if (saved.type === 'file') element.replaceWith(saved.element);
    else { element.value = saved.value; element.checked = saved.checked; }
  }
}
function openModal(html, renderer) {
  modalRenderer = renderer;
  $('#modal-content').innerHTML = html;
  if (!$('#modal').open) $('#modal').showModal();
}
function closeModal() {
  if ($('#modal').open) $('#modal').close();
  modalRenderer = null;
}
function refreshModal() {
  if (!$('#modal').open || !modalRenderer) return;
  const fields = captureFields($('#modal-content'));
  modalRenderer();
  restoreFields($('#modal-content'), fields);
  if ($('#compare-a')) updateComparison();
}
function artDetail(id) {
  const artwork = artworkList().find(artwork => artwork.id === id);
  if (!artwork) return;
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('art.eyebrow')}</span><h2>${esc(artwork.title)}</h2><p>${esc(artwork.artist)} · ${esc(artwork.date)}</p></div>
    <div class="detail-grid"><img src="${esc(artwork.image)}" alt="${esc(artwork.title)}" referrerpolicy="no-referrer"><div><span class="tag">${esc(artwork.skill)}</span><h3>${msg('art.observe')}</h3><p>${esc(artwork.observation)}</p><h3>${msg('art.practice')}</h3><p>${msg('art.practiceText')}</p>
    <button class="btn primary" data-action="study-art" data-id="${esc(artwork.id)}">${msg('art.study')} ${icon('arrow')}</button><button class="btn secondary" data-action="favorite" data-id="${esc(artwork.id)}">${msg(state.favorites.includes(artwork.id) ? 'art.remove' : 'art.save')}</button>
    ${artwork.source ? `${creditBlock(artwork)}<button class="btn secondary" data-action="copy-credit" data-id="${esc(artwork.id)}">${msg('refs.copy')}</button><button class="delete reference-remove" data-action="remove-reference" data-id="${esc(artwork.id)}">${msg('refs.remove')}</button>` : `<span class="detail-source">${msg('art.localSource')}</span><p class="detail-source">${esc(artwork.rights)}</p>`}</div></div>`, () => artDetail(id));
}
function trackDetail(id) {
  const track = tracks[id];
  if (!track) return;
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('tracks.yourPath')}</span><h2>${esc(track.name)}</h2><p>${esc(track.subtitle)} ${msg('tracks.repeat')}</p></div>
    <button class="btn secondary small" data-action="choose-track" data-id="${id}">${msg(state.track === id ? 'tracks.selected' : 'tracks.choose')}</button>
    <div class="lesson-list">${track.lessons.map((lesson, i) => `<article class="lesson"><span class="lesson-num">${state.sessions.some(session => session.exercise === lesson.id) ? '✓' : i + 1}</span><div><h3>${esc(lesson.title)}</h3><p>${esc(lesson.description)}</p></div><button class="btn secondary small" data-action="start-lesson" data-track="${id}" data-id="${lesson.id}">${msg('tracks.try')} ${icon('arrow')}</button></article>`).join('')}</div>`, () => trackDetail(id));
}
function start(track = state.track, lesson = nextLesson(track), reference = null) {
  if (active) { timerModal(); toast(t('timer.existing')); return; }
  active = {exercise: lesson.id, track, referenceId: reference?.id, minutes: state.minutes, elapsed: 0, resumedAt: Date.now(), running: true};
  timerModal();
  render();
  clearInterval(timerInterval);
  timerInterval = setInterval(updateTimer, 500);
}
function timerModal() {
  if (!active) return;
  const lesson = activeLesson(), reference = artworkList().find(artwork => artwork.id === active.referenceId);
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('timer.eyebrow')}</span><h2>${esc(lesson.title)}</h2><p>${esc(lesson.description)}</p></div>
    ${reference ? `<img src="${esc(reference.image)}" alt="${esc(reference.title)}" referrerpolicy="no-referrer" style="height:150px;width:100%;object-fit:contain;background:#eeeade;border-radius:5px">${reference.source ? creditBlock(reference, true) : ''}` : ''}
    <div class="timer" id="timer-value"></div><p class="timer-status" id="timer-status"></p><div class="timer-controls"><button class="btn secondary" data-action="pause" id="pause-button">${msg('common.pause')}</button><button class="btn primary" data-action="finish">${msg('timer.finish')} ${icon('arrow')}</button></div>
    <div class="criterion"><strong>${msg('timer.question')}</strong>${esc(lesson.criterion)}</div><p class="small-copy muted" style="margin-top:15px">${esc(lesson.tip)} ${msg('timer.window')}</p><div class="form-actions"><button class="delete" data-action="discard-session">${msg('timer.discard')}</button></div>`, timerModal);
  updateTimer();
}
function updateTimer() {
  if (!active) return;
  const seconds = Math.max(0, Math.ceil((active.minutes * 60000 - elapsed(active)) / 1000));
  const value = $('#timer-value');
  if (value) value.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const status = $('#timer-status');
  if (status) status.textContent = t(!active.running ? 'timer.paused' : seconds ? 'timer.running' : 'timer.elapsed');
  const pause = $('#pause-button');
  if (pause) pause.textContent = t(active.running ? 'common.pause' : 'common.resume');
}
function finish() {
  if (!active) return;
  active.elapsed = elapsed(active);
  active.running = false;
  finishDraft = {minutes: Math.round(active.elapsed / 6000) / 10, track: active.track, exercise: active.exercise, date: dateKey()};
  entryForm({...finishDraft, title: activeLesson().title}, true);
}
function entryForm(entry = {}, fromSession = false) {
  const editing = !!entry.id;
  openModal(`<div class="modal-head"><span class="eyebrow">${msg(fromSession ? 'entry.trace' : 'nav.notebook')}</span><h2>${msg(editing ? 'entry.edit' : 'entry.title')}</h2><p>${msg(fromSession ? 'entry.durationHint' : 'entry.subtitle')}</p></div>
    <form id="entry-form" data-id="${esc(entry.id || '')}" data-session="${fromSession}">
    <div class="form-field"><label for="entry-title">${msg('entry.name')}</label><input id="entry-title" name="title" maxlength="200" value="${esc(entry.title || '')}" required></div>
    <div class="compare-grid" style="margin:0"><div class="form-field"><label for="entry-date">${msg('entry.date')}</label><input id="entry-date" name="date" type="date" value="${esc(entry.date || dateKey())}" required></div><div class="form-field"><label for="entry-minutes">${msg('entry.minutes')}</label><input id="entry-minutes" name="minutes" type="number" min="0" max="1440" step="0.1" value="${entry.minutes ?? state.minutes}" required></div></div>
    <div class="form-field"><label for="entry-track">${msg('common.skill')}</label><select id="entry-track" name="track">${Object.entries(tracks).map(([id, track]) => `<option value="${id}" ${(entry.track || 'free') === id ? 'selected' : ''}>${esc(track.name)}</option>`).join('')}<option value="free" ${!entry.track || entry.track === 'free' ? 'selected' : ''}>${msg('common.free')}</option></select></div>
    <div class="form-field"><label for="entry-note">${msg('entry.note')}</label><textarea id="entry-note" name="note" maxlength="3000" placeholder="${msg('entry.notePlaceholder')}">${esc(entry.note || '')}</textarea></div>
    <div class="form-field"><label for="entry-next">${msg('entry.next')}</label><input id="entry-next" name="next" maxlength="1000" value="${esc(entry.next || '')}" placeholder="${msg('entry.nextPlaceholder')}"></div>
    <div class="form-field"><label for="entry-image">${msg('entry.image')}</label><input id="entry-image" name="image" type="file" accept="image/jpeg,image/png,image/webp"><small>${msg('entry.imageHint')}</small>${entry.image ? `<label><input style="width:auto" type="checkbox" name="removeImage"> ${msg('entry.removeImage')}</label>` : ''}</div>
    <div class="form-actions"><button type="button" class="btn secondary" data-action="${fromSession ? 'resume' : 'close'}">${msg(fromSession ? 'entry.return' : 'common.cancel')}</button><button type="submit" class="btn primary">${msg('entry.save')} ${icon('check')}</button></div></form>`, () => entryForm(entry, fromSession));
}
function goalForm() {
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('home.goal')}</span><h2>${msg('goal.title')}</h2><p>${msg('goal.subtitle')}</p></div>
    <form id="goal-form"><div class="form-field"><label for="goal">${msg('goal.current')}</label><input id="goal" name="goal" value="${esc(state.goal)}" placeholder="${msg('default.goal')}" maxlength="160"></div>
    <div class="form-field"><label for="goal-track">${msg('goal.path')}</label><select id="goal-track" name="track">${Object.entries(tracks).map(([id, track]) => `<option value="${id}" ${id === state.track ? 'selected' : ''}>${esc(track.name)}</option>`).join('')}</select></div><div class="form-actions"><button class="btn primary">${msg('goal.save')}</button></div></form>`, goalForm);
}
function languageSelect(id) {
  return `<label class="language-control" for="${id}"><span>${msg('app.language')}</span><select id="${id}" data-language-select>${Object.entries(languages).map(([code, label]) => `<option value="${code}" lang="${code}" ${code === locale ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
}
function settings() {
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('settings.eyebrow')}</span><h2>${msg('settings.title')}</h2><p>${msg('settings.storage')}</p></div>
    ${languageSelect('settings-language')}<div class="notice">${msg('settings.local')}</div>
    <div class="form-actions" style="justify-content:start"><button class="btn secondary" data-action="goal">${msg('settings.editGoal')}</button><button class="btn primary" data-action="export">${msg('settings.export')}</button></div>
    <div class="modal-section"><h3>${msg('settings.restore')}</h3><form id="import-form"><div class="form-field"><label for="backup">${msg('settings.backup')}</label><input id="backup" type="file" name="backup" accept="application/json,.json" required><small>${msg('settings.restoreHint')}</small></div><button class="btn secondary small" type="submit">${msg('settings.read')}</button></form></div>
    <div class="modal-section"><h3>${msg('settings.gallery')}</h3><p class="muted" style="font-size:12px;margin-top:8px">${msg('settings.museum')}</p></div>`, settings);
}
function sources() {
  const entries = [
    ['habits', 'https://doi.org/10.1002/ejsp.674'],
    ['intentions', 'https://doi.org/10.1016/S0065-2601%2806%2938002-1'],
    ['learning', 'https://www.psychologicalscience.org/publications/journals/pspi/learning-techniques.html'],
    ['rights', 'https://api.artic.edu/docs/'],
  ];
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('app.sources')}</span><h2>${msg('sources.title')}</h2><p>${msg('sources.intro')}</p></div><ul class="source-list">${entries.map(([key, url]) => `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${msg(`sources.${key}`)}</a><br>${msg(`sources.${key}Text`)}</li>`).join('')}</ul><div class="modal-section"><h3>${msg('refs.discover')}</h3><ul class="source-list">${[
    ['Wikimedia Commons', 'https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia'],
    ['The Metropolitan Museum of Art', 'https://www.metmuseum.org/about-the-met/policies-and-documents/open-access'],
    ['Cleveland Museum of Art', 'https://www.clevelandart.org/open-access'],
    ['Creative Commons', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  ].map(([name, url]) => `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${esc(name)}</a></li>`).join('')}</ul></div><div class="notice">${msg('sources.disclaimer')}</div>`, sources);
}
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function calendar() {
  const routine = state.routine;
  if (!routine.days.length) return;
  const date = new Date();
  date.setHours(Number(routine.time.slice(0, 2)), Number(routine.time.slice(3)), 0, 0);
  for (let i = 0; i < 8; i++) {
    if (routine.days.includes(date.getDay()) && date > new Date()) break;
    date.setDate(date.getDate() + 1);
  }
  const stamp = dateKey(date).replaceAll('-', '') + 'T' + routine.time.replace(':', '') + '00';
  const days = routine.days.map(day => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][day]).join(',');
  const calendarText = value => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atelier//Personal routine//EN', 'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@atelier.local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')}`,
    `DTSTART:${stamp}`, `DURATION:PT${state.minutes}M`, `RRULE:FREQ=WEEKLY;BYDAY=${days}`,
    `SUMMARY:${calendarText(t('calendar.summary'))}`, `DESCRIPTION:${calendarText(t('calendar.description'))}`,
    'END:VEVENT', 'END:VCALENDAR',
  ];
  download('atelier-routine.ics', lines.join('\r\n') + '\r\n', 'text/calendar;charset=utf-8');
  toast(t('toast.calendar'));
}
function compare() {
  if (state.sessions.length < 2) { toast(t('toast.compare')); return; }
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('compare.eyebrow')}</span><h2>${msg('compare.title')}</h2><p>${msg('compare.subtitle')}</p></div><div class="compare-grid">${['a', 'b'].map((id, i) => `<section><label class="field-label" for="compare-${id}">${msg(i ? 'compare.recent' : 'compare.earlier')}</label><select id="compare-${id}">${state.sessions.map((session, j) => `<option value="${session.id}" ${j === (i ? state.sessions.length - 1 : 0) ? 'selected' : ''}>${esc(session.title)} · ${esc(dateLabel(session.date))}</option>`).join('')}</select><div id="compare-view-${id}"></div></section>`).join('')}</div>`, compare);
  updateComparison();
}
function updateComparison() {
  for (const id of ['a', 'b']) {
    const session = state.sessions.find(session => session.id === $(`#compare-${id}`)?.value);
    if (session) $(`#compare-view-${id}`).innerHTML = `${session.image ? `<img src="${esc(session.image)}" alt="${esc(session.title)}">` : `<div class="notice">${msg('compare.noImage')}</div>`}<p>${esc(session.note || t('compare.noNote'))}</p>${session.next ? `<p class="muted">${msg('notebook.next')} ${esc(session.next)}</p>` : ''}`;
  }
}
async function loadCollection(provider) {
  if (!Object.hasOwn(providerNames, provider) || loadingProviders.has(provider)) return;
  if (state.references.length >= REFERENCE_LIMIT) { toast(t('refs.limit')); return; }
  const query = ['met', 'commons'].includes(provider) ? collectionSearch.trim() : '';
  const key = `${provider}:${query}`, batch = providerBatches.get(key) || 0, generation = galleryGeneration;
  loadingProviders.add(provider); render();
  try {
    const result = await loadProvider(provider, {query, batch});
    if (generation !== galleryGeneration) return;
    const incoming = result.references.filter(reference => !state.references.some(existing => existing.id === reference.id));
    const accepted = incoming.slice(0, REFERENCE_LIMIT - state.references.length);
    if (accepted.length && !commit(next => { next.references.push(...accepted); })) return;
    providerBatches.set(key, batch + 1);
    providerReports.set(provider, {key: result.references.length || result.rejected || result.failed ? 'refs.report' : 'refs.empty', parameters: {added: accepted.length, rejected: result.rejected, failed: result.failed}});
    if (accepted.length < incoming.length) toast(t('refs.limit'));
  } catch {
    providerReports.set(provider, {key: 'refs.networkError'});
  } finally {
    loadingProviders.delete(provider);
    if (page() === 'gallery') render();
  }
}
function creditBlock(reference, compact = false) {
  const license = licenses[reference.license];
  if (!license) return '';
  const reuseKey = license.shareAlike ? 'refs.shareAlike' : reference.license.startsWith('cc-by-') ? 'refs.attribution' : 'refs.publicDomain';
  return `<div class="reference-credit ${compact ? 'compact' : ''}">
    ${compact ? '' : `<h3>${msg('refs.credit')}</h3>`}
    <p>${reference.artistUrl ? `<a href="${esc(reference.artistUrl)}" target="_blank" rel="noopener noreferrer">${esc(reference.artist)}</a>` : esc(reference.artist)} · ${esc(reference.title)}</p>
    <p class="credit-line">${esc(reference.credit)}</p><a href="${esc(reference.source)}" target="_blank" rel="noopener noreferrer">${msg('refs.source')}</a>
    <a class="license-link" href="${license.url}" target="_blank" rel="noopener noreferrer">${esc(license.name)}</a>
    ${compact ? '' : `<p>${msg(reference.provider === 'custom' ? 'refs.manualLicense' : 'refs.reportedLicense')}</p><p>${msg(reuseKey)}</p><p>${esc(reference.changes)} ${msg('refs.displayOnly')}</p>`}
    </div>`;
}
async function copyCredit(id) {
  const reference = state.references.find(reference => reference.id === id);
  if (!reference) return;
  const license = licenses[reference.license];
  const condition = license.shareAlike ? 'refs.shareAlike' : reference.license.startsWith('cc-by-') ? 'refs.attribution' : 'refs.publicDomain';
  const credit = attributionText(reference, `${t('refs.displayOnly')}\n${t(condition)}`);
  try { await navigator.clipboard.writeText(credit); toast(t('refs.copied')); }
  catch { openModal(`<div class="modal-head"><h2>${msg('refs.copyFallback')}</h2></div><textarea class="credit-copy" readonly aria-label="${msg('refs.credit')}">${esc(credit)}</textarea>`, () => copyCredit(id)); }
}
function removeReferenceConfirmation(id) {
  if (!state.references.some(reference => reference.id === id)) return;
  openModal(`<div class="modal-head"><h2>${msg('refs.remove')}</h2><p>${msg('refs.removeConfirm')}</p></div><div class="form-actions"><button class="btn secondary" data-action="close">${msg('common.cancel')}</button><button class="btn primary" data-action="confirm-remove-reference" data-id="${esc(id)}">${msg('refs.remove')}</button></div>`, () => removeReferenceConfirmation(id));
}
function referenceForm() {
  openModal(`<div class="modal-head"><span class="eyebrow">${msg('nav.gallery')}</span><h2>${msg('refs.add')}</h2><p>${msg('refs.formIntro')}</p></div>
    <form id="commons-form"><div class="form-field"><label for="commons-url">${msg('refs.commonsUrl')}</label><input id="commons-url" name="url" type="url" placeholder="https://commons.wikimedia.org/wiki/File:…" required maxlength="2048"></div><button class="btn secondary" type="submit">${msg('refs.import')}</button></form>
    <section class="modal-section"><h3>${msg('refs.manual')}</h3><form id="reference-form">
    <div class="form-field"><label for="reference-title">${msg('entry.name')}</label><input id="reference-title" name="title" maxlength="300" required></div>
    <div class="form-field"><label for="reference-artist">${msg('refs.artist')}</label><input id="reference-artist" name="artist" maxlength="500" required></div>
    <div class="form-field"><label for="reference-artist-url">${msg('refs.artistUrl')}</label><input id="reference-artist-url" name="artistUrl" type="url" maxlength="2048" placeholder="https://"></div>
    <div class="form-field"><label for="reference-source">${msg('refs.sourceUrl')}</label><input id="reference-source" name="source" type="url" maxlength="2048" placeholder="https://" required></div>
    <div class="form-field"><label for="reference-image">${msg('refs.imageUrl')}</label><input id="reference-image" name="image" type="url" maxlength="2048" placeholder="https://" required></div>
    <div class="form-field"><label for="reference-license">${msg('refs.license')}</label><select id="reference-license" name="license" required><option value="">—</option>${Object.entries(licenses).map(([id, license]) => `<option value="${id}">${esc(license.name)}</option>`).join('')}</select></div>
    <div class="form-field"><label for="reference-credit">${msg('refs.creditLine')}</label><textarea id="reference-credit" name="credit" maxlength="1500" required></textarea></div>
    <div class="form-field"><label for="reference-changes">${msg('refs.changes')}</label><input id="reference-changes" name="changes" maxlength="1000"></div>
    <div class="form-field"><label for="reference-track">${msg('common.skill')}</label><select id="reference-track" name="track">${Object.entries(tracks).map(([id, track]) => `<option value="${id}">${esc(track.name)}</option>`).join('')}</select></div>
    <div class="form-field"><label for="reference-observation">${msg('art.observe')}</label><textarea id="reference-observation" name="observation" maxlength="2000"></textarea></div>
    <label class="rights-confirm"><input id="reference-confirm" name="rights" type="checkbox" required> ${msg('refs.confirmRights')}</label><div class="notice">${msg('refs.shareAlike')}</div>
    <button class="btn primary" type="submit">${msg('refs.add')}</button></form></section><p class="gallery-note">${msg('refs.privacy')}</p>`, referenceForm);
}
async function submitReference(form, data) {
  if (state.references.length >= REFERENCE_LIMIT) { toast(t('refs.limit')); return; }
  const generation = galleryGeneration, button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    let reference;
    if (form.id === 'commons-form') reference = await importCommons(data.get('url'));
    else {
      if (!data.get('rights') || (data.get('artistUrl') && !httpsUrl(data.get('artistUrl')))) throw Error('invalid-reference');
      reference = normalizeReference({id: `custom-${crypto.randomUUID()}`, ...Object.fromEntries(data)});
      if (!reference) throw Error('invalid-reference');
    }
    if (generation !== galleryGeneration) return;
    if (!state.references.some(existing => existing.id === reference.id) && state.references.length >= REFERENCE_LIMIT) { toast(t('refs.limit')); return; }
    if (commit(next => {
      next.references = next.references.filter(existing => existing.id !== reference.id);
      next.references.push(reference);
    })) {
      gallerySearch = ''; galleryFilter = 'all'; gallerySource = 'all'; gallerySaved = false;
      closeModal(); location.hash = 'gallery'; render(); artDetail(reference.id); toast(t('refs.saved'));
    }
  } catch (error) {
    toast(t({'invalid-commons-url': 'refs.invalidCommons', 'unsupported-rights': 'refs.unsupported', 'invalid-reference': 'refs.invalid'}[error.message] || 'refs.networkError'));
  } finally { button.disabled = false; }
}

async function prepareImage(file) {
  if (!file?.size) return '';
  if (file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw Error(t('error.image'));
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { throw Error(t('error.imageRead')); }
  const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fffefa'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  return canvas.toDataURL('image/jpeg', .8);
}
function discardConfirmation() {
  openModal(`<div class="modal-head"><h2>${msg('confirm.discard')}</h2><p>${msg('confirm.discardText')}</p></div><div class="form-actions"><button class="btn secondary" data-action="resume">${msg('entry.return')}</button><button class="btn primary" data-action="confirm-discard">${msg('confirm.discardAction')}</button></div>`, discardConfirmation);
}
function deleteConfirmation(id) {
  openModal(`<div class="modal-head"><h2>${msg('confirm.delete')}</h2><p>${msg('confirm.deleteText')}</p></div><div class="form-actions"><button class="btn secondary" data-action="close">${msg('common.cancel')}</button><button class="btn primary" data-action="confirm-delete" data-id="${esc(id)}">${msg('confirm.deleteAction')}</button></div>`, () => deleteConfirmation(id));
}
function restoreConfirmation() {
  openModal(`<div class="modal-head"><h2>${msg('confirm.restore')}</h2><p>${msg('confirm.restoreText', {incoming: number(pendingImport.sessions.length), existing: number(state.sessions.length)})}</p><p>${msg('refs.restoreCount', {count: pendingImport.references.length})}</p></div><div class="form-actions"><button class="btn secondary" data-action="export">${msg('confirm.export')}</button><button class="btn secondary" data-action="close">${msg('common.cancel')}</button><button class="btn primary" data-action="confirm-import">${msg('confirm.replace')}</button></div>`, restoreConfirmation);
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const {action, id} = button.dataset;
  const actions = {
    close: closeModal, sources, settings, goal: goalForm,
    art: () => artDetail(id), track: () => trackDetail(id), start: () => start(),
    'start-lesson': () => {
      const track = button.dataset.track, lesson = tracks[track]?.lessons.find(lesson => lesson.id === id);
      if (lesson) start(track, lesson);
    },
    'choose-track': () => {
      if (tracks[id] && commit(next => { next.track = id; })) { closeModal(); render(); toast(t('toast.goal')); }
    },
    duration: () => { if (commit(next => { next.minutes = Number(button.dataset.minutes); })) render(); },
    favorite: () => {
      if (commit(next => { next.favorites = next.favorites.includes(id) ? next.favorites.filter(value => value !== id) : [...next.favorites, id]; })) {
        render();
        if ($('#modal').open) artDetail(id);
        toast(t(state.favorites.includes(id) ? 'toast.saved' : 'toast.removed'));
      }
    },
    'study-art': () => {
      const artwork = artworkList().find(artwork => artwork.id === id);
      if (artwork) start(artwork.track, nextLesson(artwork.track), artwork);
    },
    free: () => start('free', freeLesson()), resume: timerModal,
    pause: () => {
      if (active) {
        active.elapsed = elapsed(active); active.resumedAt = Date.now();
        active.running = !active.running; updateTimer();
      }
    },
    finish, 'discard-session': discardConfirmation,
    'confirm-discard': () => {
      active = null; finishDraft = null; clearInterval(timerInterval); closeModal(); render();
    },
    'new-entry': () => entryForm(),
    'edit-entry': () => {
      const entry = state.sessions.find(session => session.id === id);
      if (entry) entryForm(entry);
    },
    'delete-entry': () => deleteConfirmation(id),
    'confirm-delete': () => {
      if (commit(next => { next.sessions = next.sessions.filter(session => session.id !== id); })) {
        closeModal(); render(); toast(t('toast.deleted'));
      }
    },
    'saved-filter': () => { gallerySaved = !gallerySaved; render(); },
    'clear-filters': () => { gallerySaved = false; gallerySearch = ''; galleryFilter = 'all'; gallerySource = 'all'; render(); },
    'load-provider': () => loadCollection(id), 'add-reference': referenceForm,
    'copy-credit': () => copyCredit(id), 'remove-reference': () => removeReferenceConfirmation(id),
    'confirm-remove-reference': () => {
      if (commit(next => { next.references = next.references.filter(reference => reference.id !== id); next.favorites = next.favorites.filter(value => value !== id); })) {
        closeModal(); render(); toast(t('refs.removed'));
      }
    }, calendar,
    restart: () => { if (commit(next => { next.minutes = 5; })) start(); },
    compare,
    export: () => {
      download(`atelier-notebook-${dateKey()}.json`, JSON.stringify(state, null, 2), 'application/json');
      toast(t('toast.export'));
    },
    'confirm-import': () => {
      if (!pendingImport) return;
      if (active) { toast(t('error.restoreActive')); return; }
      if (commit(next => Object.assign(next, pendingImport))) {
        galleryGeneration++; providerBatches.clear(); providerReports.clear();
        pendingImport = null; closeModal(); render(); toast(t('toast.restored'));
      }
    },
  };
  if (actions[action]) actions[action]();
});
document.addEventListener('input', event => {
  if (event.target.id === 'collection-search') collectionSearch = event.target.value;
  if (event.target.id === 'gallery-search') {
    gallerySearch = event.target.value;
    $('#gallery-results').innerHTML = galleryResults();
  }
});
document.addEventListener('change', event => {
  if (event.target.matches('[data-language-select]')) switchLanguage(event.target.value);
  if (event.target.id === 'gallery-source') { gallerySource = event.target.value; $('#gallery-results').innerHTML = galleryResults(); }
  if (event.target.id === 'gallery-filter') {
    galleryFilter = event.target.value; $('#gallery-results').innerHTML = galleryResults();
  }
  if (event.target.id.startsWith('compare-')) updateComparison();
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (!['routine-form', 'goal-form', 'entry-form', 'import-form', 'reference-form', 'commons-form'].includes(form.id)) return;
  event.preventDefault();
  const data = new FormData(form);
  if (form.id === 'reference-form' || form.id === 'commons-form') { await submitReference(form, data); return; }
  if (form.id === 'routine-form') {
    if (commit(next => { next.routine = {days: data.getAll('days').map(Number), time: data.get('time'), cue: data.get('cue').trim(), target: Number(data.get('target'))}; })) {
      render(); toast(t('toast.routine'));
    }
  }
  if (form.id === 'goal-form') {
    if (commit(next => { next.goal = data.get('goal').trim(); next.track = data.get('track'); })) {
      closeModal(); render(); toast(t('toast.intention'));
    }
  }
  if (form.id === 'entry-form') {
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const editing = state.sessions.find(session => session.id === form.dataset.id), fromSession = form.dataset.session === 'true';
      const image = await prepareImage(data.get('image'));
      const entry = {
        id: editing?.id || crypto.randomUUID(), title: data.get('title').trim(), date: data.get('date'),
        minutes: Number(data.get('minutes')), track: data.get('track'), note: data.get('note').trim(), next: data.get('next').trim(),
        image: image || (data.get('removeImage') ? '' : editing?.image || ''),
        exercise: editing?.exercise || (fromSession && finishDraft?.track === data.get('track') ? finishDraft.exercise : ''),
      };
      if (!entry.title || !validDate(entry.date) || !Number.isFinite(entry.minutes) || entry.minutes < 0 || entry.minutes > 1440) throw Error(t('error.entry'));
      if (!editing && state.sessions.length >= 200) throw Error(t('error.limit'));
      if (commit(next => {
        if (editing) next.sessions = next.sessions.map(session => session.id === editing.id ? entry : session);
        else next.sessions.push(entry);
      })) {
        if (fromSession) { active = null; finishDraft = null; clearInterval(timerInterval); }
        closeModal(); location.hash = 'notebook'; render(); toast(t('toast.entry'));
      }
    } catch (error) { toast(error.message || t('error.imageRead')); }
    finally { button.disabled = false; }
  }
  if (form.id === 'import-form') {
    try {
      const file = data.get('backup');
      if (!file?.size || file.size > 10 * 1024 * 1024) throw Error(t('error.backupSize'));
      let raw;
      try { raw = JSON.parse(await file.text()); } catch { throw Error(t('error.backup')); }
      if (raw?.version !== 1 || !Array.isArray(raw.sessions)) throw Error(t('error.backup'));
      const imported = normalize(raw);
      if (imported.sessions.length !== raw.sessions.length) throw Error(t('error.backupEntries'));
      if (raw.references !== undefined && (!Array.isArray(raw.references) || imported.references.length !== raw.references.length)) throw Error(t('refs.backupInvalid'));
      pendingImport = imported;
      restoreConfirmation();
    } catch (error) { toast(error.message || t('error.file')); }
  }
});
$('#modal-close').addEventListener('click', closeModal);
$('#modal').addEventListener('click', event => {
  if (event.target !== $('#modal')) return;
  const bounds = $('#modal').getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeModal();
});
$('#settings-button').addEventListener('click', settings);
$('#sources-button').addEventListener('click', sources);
function searchShortcut() {
  closeModal(); location.hash = 'gallery'; render(); $('#gallery-search')?.focus();
}
$('#search-shortcut').addEventListener('click', searchShortcut);
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); searchShortcut(); }
});
window.addEventListener('hashchange', () => { render(); window.scrollTo({top: 0}); });
window.addEventListener('beforeunload', event => { if (active) { event.preventDefault(); event.returnValue = ''; } });
document.addEventListener('error', event => {
  if (event.target.tagName === 'IMG') {
    const image = event.target;
    image.style.objectFit = 'contain'; image.alt = t('error.imageUnavailable'); image.style.padding = '16px';
  }
}, true);
$('#language-select').innerHTML = Object.entries(languages).map(([code, label]) => `<option value="${code}" lang="${code}">${esc(label)}</option>`).join('');
localizeShell();
render();
if (storageWarning) toast(t('error.readStorage'));
