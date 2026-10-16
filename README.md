# Atelier

A personal atelier for digital artists: inspiration, guided practice, and a private notebook. Responsive, with no JavaScript dependencies to install. English is the default language; the interface, exercises, and reference descriptions are also available in French, Spanish, German, Italian, and Portuguese.

## Run locally

Requirements: Python 3. Node.js 20 or later is needed only for tests.

```sh
python -m http.server 8000 --directory dist
```

Open http://localhost:8000. JavaScript modules require an HTTP server; do not open `index.html` directly using `file://`. There is no build step.

## Features

- Three learning paths with four exercises each: composition, light and values, character and gesture.
- Sessions of 5, 15, or 30 minutes; pause and resume; recorded duration excludes pauses.
- A finite gallery with search, filters, bookmarks, and four original illustrations.
- Optional loading of two artworks through the public Art Institute of Chicago API, after checking `is_public_domain`.
- A notebook with notes, local images, editing, confirmed deletion, and comparison.
- JSON export/import with confirmation before replacing existing data.
- A flexible routine and recurring calendar appointments exported as `.ics` files.
- A language selector in the header and settings, with a remembered preference. Switching languages does not reset a running session, bookmarks, or form drafts.

## Internationalization

The initial language is English, regardless of the browser language. The choice is stored separately in `localStorage` under `atelier.language`. If storage is unavailable, the interface still works and a language change applies for the current visit. Unsupported saved languages fall back to English.

`dist/i18n.js` provides translation lookup, interpolation, plural rules, and weekday names. Each supported language has a complete flat catalog in `dist/locales/`. `dist/data.js` builds translated learning paths and references from stable IDs. Dates, numbers, weekday names, and routine times use `Intl` with the selected locale. HTML language, page title, metadata, accessible labels, messages, and calendar descriptions update with the language.

To add a language:

1. Copy `dist/locales/en.js` to a new locale module and translate every value, retaining keys and `{placeholder}` names. Translate whole messages rather than assembling grammatical fragments. Plural messages use `.one` and `.other`; add additional plural categories when needed.
2. Import the catalog and register its language code and native name in `dist/i18n.js`.
3. Run the tests and check the main pages, dialogs, and narrow layouts in a browser.

Missing messages fall back to English. Catalog tests verify key coverage and interpolation placeholders. Built-in suggestions are displayed through translations without storing translated content as user data. Notes, titles, goals, routine cues, imported backups, and museum-provided artwork metadata are kept in their original language. Existing `atelier.v1` notebooks, exercise IDs, favorites, and French route links (`#atelier`, `#galerie`, `#parcours`, `#carnet`) remain supported. New links use English routes.

## Data and limitations

Notebook data is stored in `localStorage` under `atelier.v1`, in this browser on this device. There is no sync, account system, or advertising analytics. Private browsing or clearing browser data can remove the notebook: use JSON export for backups. The notebook is limited to 200 studies, and the browser also imposes its own storage quota. Imported images (JPEG, PNG, WebP; maximum 5 MB) are resized to at most 1,200 px and stored as JPEG. Exceeding storage quota shows an error without claiming a successful save.

Active sessions stay in memory. Reloading or closing the page loses an unsaved session; the browser displays a navigation warning when supported. The timer is indicative and does not measure time actually spent drawing. Sessions are self-reported.

Optional museum loading contacts `api.artic.edu` and `www.artic.edu`. No notebook content is sent to the museum. The main application works without these requests. Image import and some other features require a recent browser.

Illustrations in `dist/assets/` are original and released under CC0. External works follow their provider’s stated rights. No other artists’ ArtStation, manga, or cartoon content is redistributed; integrating such content requires permission. Exercises are educational proposals that have not yet been validated by an art teacher. Research notes distinguish general findings from hypotheses about applying them to drawing.

## Tests

```sh
node --test tests/*.test.mjs
```

Tests cover timing outside pauses, local calendar weeks, backup normalization, dates, image validation, quota errors, translation completeness, pluralization, locale persistence, and stable content IDs. Browser checks should also cover language switching during a session, unsaved form preservation, notebook import/export, and responsive layouts.
