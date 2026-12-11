# Runs inside asc_meta.py (MODE=release): puts version VERSION on the App Store page with its newest build and submits it for review.
# Every step checks what is already there first, so running it again is safe.
VERSION = os.environ.get('VERSION', '').strip()
if not VERSION: print('ERR no VERSION'); sys.exit(1)
WHATS = {
  'tr': "• Birden çok Instagram hesabını tek yerde planla\n• Hesaplar arası güvenli senkron: bir cihaz diğerinin planını silemez\n• Müşteri linki: müşterin grid'i görür, sıra ve açıklama önerir, sen onaylarsın\n• Paylaşım saati bildirimleri ve tek dokunuşla paylaş\n• Daha derli toplu telefon ekranı",
  'en': "• Plan several Instagram accounts in one place\n• Safer sync across devices: one device can no longer erase another's plan\n• Client link: your client sees the grid and suggests order and captions, you approve\n• Posting-time reminders and one-tap sharing\n• A tidier phone screen",
}

# 1. the build, once Apple has processed it
build = None
for i in range(60):
    r = api('GET', f'/v1/builds?filter[app]={APP}&filter[preReleaseVersion.version]={VERSION}&sort=-uploadedDate&limit=1')
    if r and r['data']:
        b = r['data'][0]; st = b['attributes'].get('processingState'); print('build', b['attributes'].get('version'), st)
        if st == 'VALID': build = b; break
        if st in ('FAILED', 'INVALID'): print('ERR build', st); sys.exit(1)
    else: print('build not uploaded yet')
    time.sleep(30)
if not build: print('ERR build not ready in time'); sys.exit(1)
if build['attributes'].get('usesNonExemptEncryption') is None:
    api('PATCH', f"/v1/builds/{build['id']}", json={'data': {'type': 'builds', 'id': build['id'], 'attributes': {'usesNonExemptEncryption': False}}})

# 2. the version page: reuse an editable one, else make it
vers = api('GET', f'/v1/apps/{APP}/appStoreVersions?filter[platform]=IOS&limit=20')['data']
EDIT = ('PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY')
v = next((x for x in vers if x['attributes']['versionString'] == VERSION), None) or next((x for x in vers if x['attributes'].get('appStoreState') in EDIT), None)
prev = next((x for x in vers if x['attributes'].get('appStoreState') == 'READY_FOR_SALE'), None)
if v and v['attributes']['versionString'] != VERSION:
    api('PATCH', f"/v1/appStoreVersions/{v['id']}", json={'data': {'type': 'appStoreVersions', 'id': v['id'], 'attributes': {'versionString': VERSION}}})
if not v:
    v = api('POST', '/v1/appStoreVersions', json={'data': {'type': 'appStoreVersions', 'attributes': {'platform': 'IOS', 'versionString': VERSION, 'releaseType': 'AFTER_APPROVAL'},
        'relationships': {'app': {'data': {'type': 'apps', 'id': APP}}}}})['data']
st = v['attributes'].get('appStoreState'); print('version', v['id'], VERSION, st)
if st in ('WAITING_FOR_REVIEW', 'IN_REVIEW', 'PENDING_DEVELOPER_RELEASE', 'READY_FOR_SALE'): print('already submitted:', st); sys.exit(0)
api('PATCH', f"/v1/appStoreVersions/{v['id']}", json={'data': {'type': 'appStoreVersions', 'id': v['id'], 'attributes': {'releaseType': 'AFTER_APPROVAL'}}})

# 3. what's new, in each language the page has
for l in api('GET', f"/v1/appStoreVersions/{v['id']}/appStoreVersionLocalizations")['data']:
    loc = l['attributes']['locale']; t = WHATS['tr' if loc.startswith('tr') else 'en']
    api('PATCH', f"/v1/appStoreVersionLocalizations/{l['id']}", json={'data': {'type': 'appStoreVersionLocalizations', 'id': l['id'], 'attributes': {'whatsNew': t}}})
    print('whatsNew', loc)

# 4. review contact and notes: carried over from the live version when this page has none
rd = api('GET', f"/v1/appStoreVersions/{v['id']}/appStoreReviewDetail")
if (not rd or not rd.get('data')) and prev:
    old = api('GET', f"/v1/appStoreVersions/{prev['id']}/appStoreReviewDetail")
    if old and old.get('data'):
        a = {k: old['data']['attributes'].get(k) for k in ('contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail', 'demoAccountName', 'demoAccountPassword', 'demoAccountRequired', 'notes')}
        api('POST', '/v1/appStoreReviewDetails', json={'data': {'type': 'appStoreReviewDetails', 'attributes': a, 'relationships': {'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': v['id']}}}}})
        print('review detail copied')

# 5. the build on the page
api('PATCH', f"/v1/appStoreVersions/{v['id']}/relationships/build", json={'data': {'type': 'builds', 'id': build['id']}})
print('build attached', build['attributes'].get('version'))

# 6. submit for review
subs = api('GET', f'/v1/reviewSubmissions?filter[app]={APP}&filter[platform]=IOS&filter[state]=READY_FOR_REVIEW,UNRESOLVED_ISSUES&limit=5')
sub = subs and subs['data'] and subs['data'][0]
if not sub:
    sub = api('POST', '/v1/reviewSubmissions', json={'data': {'type': 'reviewSubmissions', 'attributes': {'platform': 'IOS'}, 'relationships': {'app': {'data': {'type': 'apps', 'id': APP}}}}})['data']
items = api('GET', f"/v1/reviewSubmissions/{sub['id']}/items") or {'data': []}
if not items['data']:
    api('POST', '/v1/reviewSubmissionItems', json={'data': {'type': 'reviewSubmissionItems', 'relationships': {
        'reviewSubmission': {'data': {'type': 'reviewSubmissions', 'id': sub['id']}}, 'appStoreVersion': {'data': {'type': 'appStoreVersions', 'id': v['id']}}}}})
r = api('PATCH', f"/v1/reviewSubmissions/{sub['id']}", json={'data': {'type': 'reviewSubmissions', 'id': sub['id'], 'attributes': {'submitted': True}}})
if not r: print('ERR submit failed'); sys.exit(1)
print('SUBMITTED', VERSION, r['data']['attributes'].get('state'))
