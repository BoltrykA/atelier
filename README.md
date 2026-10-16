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
- A gallery with search, skill/source filters, bookmarks, and four original illustrations.
- Optional batch loading from Wikimedia Commons, the Met, Cleveland Museum of Art, and the Art Institute of Chicago, with per-image reuse checks.
- Commons file-page import and a form for adding references with documented licenses; credits can be copied for reuse.
- A notebook with notes, local images, editing, confirmed deletion, and comparison.
- JSON export/import with confirmation before replacing existing data.
- A flexible routine and recurring calendar appointments exported as `.ics` files.
- A language selector in the header and settings, with a remembered preference. Switching languages does not reset a running session, bookmarks, or form drafts.

## Open artwork collections

Use **Explore open collections** in the gallery to load a bounded batch from a chosen source. The collection search applies to Commons and the Met; the regular gallery search filters already loaded references. Repeat **Load more** for the next batch. Only records with an eligible image and complete credits are added. A failed source leaves existing references intact and displays a retry message. Records skipped for unsupported rights/images and failed requests are reported separately.

| Source | Accepted image rights | Reference policy |
| --- | --- | --- |
| [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | CC BY / CC BY-SA 2.0, 2.5, 3.0, 4.0; CC0 1.0; Public Domain Mark 1.0 | Reads `imageinfo.extmetadata.LicenseUrl`, author and attribution. Missing licenses/authors or reported extra restrictions are rejected. Includes digital art and traditional media. |
| [The Met](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access) | CC0 images | Requires `isPublicDomain === true` and an image from the museum image host. Dataset availability alone does not authorize image reuse. |
| [Cleveland Museum of Art](https://www.clevelandart.org/open-access) | CC0 images | Requires `share_license_status === "CC0"` and an image from its open-access CDN. |
| [Art Institute of Chicago](https://www.artic.edu/open-access/open-access-images) | CC0 images | Requires `is_public_domain === true` and a valid IIIF image ID. |

Every external card retains the artwork title, artist, credit line, source link and license link. The detail view also lists changes and reuse conditions; **Copy credit** includes these details. CC BY requires attribution and change notices; CC BY-SA additionally requires qualifying adaptations to use the same or a compatible license. Displaying a smaller image is recorded separately from artistic changes. Source metadata is kept as plain text and never inserted as HTML. The per-image license must be checked for your intended use; a site-wide policy is not substituted for it. Credit does not grant permission to reuse an otherwise restricted image.

**Add a reference** can read rights metadata from a Commons `https://commons.wikimedia.org/wiki/File:…` page. For another website, supply a title, artist, direct HTTPS image URL, source page showing the license, supported license, required credit line, and any changes. Confirm that you checked the image rights. Manually entered rights are labeled as supplied by you; the application cannot independently verify an arbitrary website’s license. Noncommercial, no-derivatives, all-rights-reserved, missing, or unrecognized licenses are not supported. Do not infer a license from an artwork being publicly viewable.

Up to 200 external references are stored alongside the notebook in the optional `references` field of `atelier.v1`. Their metadata, credits and links survive reloads, language changes, and JSON export/import; image bytes remain on their hosts. Old backups without `references` still import. Restoring a backup replaces both notebook and gallery references. Invalid/unsupported references in a backup stop restoration rather than silently discarding credits. Removing a reference also removes its bookmark, without deleting notebook studies.

No API keys or backend are needed. A deployment’s network/CSP must permit API requests to `api.artic.edu`, `collectionapi.metmuseum.org`, `openaccess-api.clevelandart.org`, and `commons.wikimedia.org`; images come from `www.artic.edu`, `images.metmuseum.org`, `openaccess-cdn.clevelandart.org`, and `upload.wikimedia.org`, plus any manually added image hosts. Provider availability, CORS, rate limits and changing metadata can affect live loading. Unit and browser fixture tests do not establish live provider availability.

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

Loading open collections contacts their public APIs. Displaying external references loads images from their original hosts, without a referrer. No notebook notes are sent to these services. The main application works without collection requests. Image import and some other features require a recent browser.

Illustrations in `dist/assets/` are original and released under CC0. External works follow their provider’s stated rights. No other artists’ ArtStation, manga, or cartoon content is redistributed; integrating such content requires permission. Exercises are educational proposals that have not yet been validated by an art teacher. Research notes distinguish general findings from hypotheses about applying them to drawing.

## Tests

```sh
node --test tests/*.test.mjs
```

Tests cover timing outside pauses, local calendar weeks, backup normalization, dates, image validation, quota errors, translation completeness, pluralization, locale persistence, and stable content IDs, per-image licensing filters, metadata sanitization, bounded collection requests, and reference backup validation. Browser checks should also cover language switching during a session, unsaved form preservation, notebook import/export, and responsive layouts.


The optional browser suite uses deterministic collection fixtures (including rejected licenses and network failures), not live provider responses. With the server running and Python's `playwright` package plus Chromium available:

```sh
python tests/gallery_browser.py --browser /usr/bin/chromium
```

It checks loading all four sources, credit copying, bookmarks after reload, Commons import, manual references, backup validation, language switching, and mobile overflow.
