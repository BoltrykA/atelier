"""Optional browser regression test. Uses fixtures; does not contact collection services."""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:8000/')
parser.add_argument('--browser', default='/usr/bin/chromium')
args = parser.parse_args()

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=args.browser, headless=True,
                                        args=['--no-sandbox', '--disable-dev-shm-usage'])
    context = browser.new_context(permissions=['clipboard-read', 'clipboard-write'])
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    calls = []

    def respond(route):
        url = route.request.url
        calls.append(url)
        if route.request.resource_type == 'image':
            route.fulfill(content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#d6c9a9"/></svg>')
            return
        if 'api.artic.edu' in url:
            data = {'data': [dict(id=10, title='Chicago artwork', artist_display='Chicago artist',
                                  image_id='safe-id', is_public_domain=True, credit_line='Chicago credit'),
                             dict(id=11, title='Restricted', is_public_domain=False)]}
        elif 'openaccess-api.clevelandart.org' in url:
            data = {'data': [dict(id=20, title='Cleveland drawing', accession_number='1967.61',
                                  share_license_status='CC0', creators=[{'description': 'Cleveland artist'}],
                                  creditline='Cleveland credit', images={'web': {'url': 'https://openaccess-cdn.clevelandart.org/art.jpg'}})]}
        elif 'collectionapi.metmuseum.org' in url:
            data = {'objectIDs': [30, 31]} if '/search?' in url else dict(
                objectID=int(url.split('/')[-1]), title='Met painting', artistDisplayName='Met artist',
                isPublicDomain=url.endswith('/30'), primaryImageSmall='https://images.metmuseum.org/art.jpg', creditLine='Met credit')
        elif 'commons.wikimedia.org' in url:
            query = parse_qs(urlsplit(url).query)
            forbidden = 'Rejected' in query.get('titles', [''])[0]
            data = {'query': {'pages': [dict(pageid=40, index=1, title='File:Digital painting.jpg', imageinfo=[dict(
                thumburl='https://upload.wikimedia.org/art.jpg', extmetadata={
                    'Artist': {'value': '<a href="https://artist.example/">Digital artist</a>'},
                    'LicenseUrl': {'value': 'https://creativecommons.org/licenses/' + ('by-nc' if forbidden else 'by-sa') + '/4.0/'},
                    'Credit': {'value': '<b>Artist supplied credit</b>'},
                })])]}}
        else:
            route.abort()
            return
        route.fulfill(json=data, headers={'Access-Control-Allow-Origin': '*'})

    for host in ['api.artic.edu', 'www.artic.edu', 'openaccess-api.clevelandart.org',
                 'openaccess-cdn.clevelandart.org', 'collectionapi.metmuseum.org',
                 'images.metmuseum.org', 'commons.wikimedia.org', 'upload.wikimedia.org', 'example.com']:
        page.route(f'https://{host}/**', respond)
    page.goto(args.url + '#gallery')
    expect(page.locator('.art-card')).to_have_count(4)
    assert not calls, 'Collections must be opt-in'
    for source in ['aic', 'cleveland', 'met', 'commons']:
        page.click(f'[data-action="load-provider"][data-id="{source}"]')
        expect(page.locator(f'[data-action="load-provider"][data-id="{source}"]')).to_be_enabled()
    expect(page.locator('.art-card')).to_have_count(8)
    saved = page.evaluate('JSON.parse(localStorage.getItem("atelier.v1"))')
    assert len(saved['references']) == 4
    assert not any(item['title'] == 'Restricted' for item in saved['references'])
    page.reload()
    expect(page.locator('.art-card')).to_have_count(8)
    # A bookmark remains visible after a reload without reloading its provider.
    page.click('[data-action="favorite"][data-id="commons-40"]')
    page.reload()
    page.click('[data-action="saved-filter"]')
    expect(page.locator('.art-card')).to_have_count(1)
    page.click('[data-action="art"][data-id="commons-40"]')
    expect(page.locator('#modal .reference-credit')).to_contain_text('CC BY-SA 4.0')
    expect(page.locator('#modal .reference-credit')).to_contain_text('compatible license')
    page.click('[data-action="copy-credit"]')
    credit = page.evaluate('navigator.clipboard.readText()')
    for text in ['Digital artist', 'Artist supplied credit', 'creativecommons.org/licenses/by-sa/4.0/', 'commons.wikimedia.org/wiki/', 'compatible license']:
        assert text in credit, text
    page.click('[data-action="study-art"]')
    expect(page.locator('#modal .reference-credit')).to_contain_text('Artist supplied credit')
    page.click('[data-action="discard-session"]')
    page.click('[data-action="confirm-discard"]')
    page.click('[data-action="saved-filter"]')
    # Unsupported Commons licenses cannot enter the persisted gallery.
    page.click('[data-action="add-reference"]')
    page.fill('#commons-url', 'https://commons.wikimedia.org/wiki/File:Rejected.jpg')
    page.click('#commons-form button')
    expect(page.locator('#toast')).to_contain_text('No supported image license')
    assert len(page.evaluate('JSON.parse(localStorage.getItem("atelier.v1")).references')) == 4
    page.fill('#commons-url', 'https://commons.wikimedia.org/wiki/File:Digital_painting.jpg')
    page.click('#commons-form button')
    expect(page.locator('#modal .reference-credit')).to_contain_text('Digital artist')
    page.click('#modal-close')
    # Manually supplied copy is safely displayed and retained across languages.
    page.click('[data-action="add-reference"]')
    values = {'title': 'My <script>window.injected=true</script> art', 'artist': 'My artist',
              'source': 'https://example.com/art', 'image': 'https://example.com/art.jpg',
              'credit': 'Credit my artist', 'changes': 'Cropped by artist'}
    for field, value in values.items():
        page.fill('#reference-' + field, value)
    page.select_option('#reference-license', 'cc-by-4.0')
    page.check('#reference-confirm')
    page.select_option('#reference-track', 'values')
    page.click('#reference-form button[type="submit"]')
    expect(page.locator('#modal .reference-credit')).to_contain_text('License supplied by you')
    assert not page.evaluate('window.injected')
    page.click('#modal-close')
    expect(page.locator('.art-card')).to_have_count(9)
    page.select_option('#gallery-source', 'custom')
    expect(page.locator('.art-card')).to_have_count(1)
    backup = page.evaluate('JSON.parse(localStorage.getItem("atelier.v1"))')
    for code in ['fr', 'es', 'de', 'it', 'pt', 'en']:
        page.select_option('#language-select', code)
        expect(page.locator('.art-card')).to_have_count(1)
        assert page.evaluate('JSON.parse(localStorage.getItem("atelier.v1"))') == backup
        assert not re.search(r'\brefs\.[a-zA-Z]', page.locator('body').inner_text())
    page.click('#settings-button')
    with page.expect_download() as result:
        page.click('[data-action="export"]')
    assert json.loads(Path(result.value.path()).read_text()) == backup
    # Invalid reference rights in a backup block restoration without touching saved data.
    invalid = json.loads(json.dumps(backup))
    invalid['references'][0]['license'] = 'all-rights-reserved'
    page.set_input_files('#backup', {'name': 'invalid.json', 'mimeType': 'application/json', 'buffer': json.dumps(invalid).encode()})
    page.click('#import-form button')
    expect(page.locator('#toast')).to_contain_text('invalid or unsupported gallery references')
    assert page.evaluate('JSON.parse(localStorage.getItem("atelier.v1"))') == backup
    page.set_input_files('#backup', {'name': 'valid.json', 'mimeType': 'application/json', 'buffer': json.dumps(backup).encode()})
    page.click('#import-form button')
    expect(page.locator('#modal')).to_contain_text('5 external references')
    page.click('[data-action="confirm-import"]')
    assert page.evaluate('JSON.parse(localStorage.getItem("atelier.v1"))') == backup
    page.select_option('#gallery-source', 'all')
    page.click('[data-action="art"][data-id="commons-40"]')
    page.click('[data-action="remove-reference"]')
    page.click('[data-action="confirm-remove-reference"]')
    assert 'commons-40' not in page.evaluate('JSON.parse(localStorage.getItem("atelier.v1")).favorites')
    expect(page.locator('.art-card')).to_have_count(8)
    # Network failure is visible and leaves saved references intact.
    page.unroute('https://api.artic.edu/**', respond)
    page.route('https://api.artic.edu/**', lambda route: route.abort())
    page.click('[data-action="load-provider"][data-id="aic"]')
    expect(page.locator('.collection-status').first).to_contain_text('could not be reached')
    expect(page.locator('.art-card')).to_have_count(8)
    # Switching language while editing keeps the reference form and its rights checkbox.
    page.click('[data-action="add-reference"]')
    page.fill('#reference-title', 'Unsaved work')
    page.check('#reference-confirm')
    page.eval_on_selector('#language-select', '(element) => {element.value="fr"; element.dispatchEvent(new Event("change", {bubbles:true}));}')
    expect(page.locator('#reference-title')).to_have_value('Unsaved work')
    expect(page.locator('#reference-confirm')).to_be_checked()
    page.click('#modal-close')
    page.set_viewport_size({'width': 375, 'height': 812})
    for code in ['fr', 'en', 'es', 'de', 'it', 'pt']:
        page.select_option('#language-select', code)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), code
    assert not errors, errors
    browser.close()
    print('Gallery browser checks passed: providers, rights, credits, persistence, import/export, language switching, and mobile layout.')
