import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { apkName, appRelease, newerVersion, releaseChecksum, releasesUrl } from '../src/data/app-release';

const name = apkName('1.10.2');
const url = `${releasesUrl}/download/v1.10.2/${name}`;
const asset = { name, browser_download_url: url, state: 'uploaded', size: 12345, digest: `sha256:${'a'.repeat(64)}` };
const payload = { tag_name: 'v1.10.2', draft: false, prerelease: false, assets: [asset] };

test('la version stable et son APK sont identifiés par tag et par empreinte', async () => {
  const release = appRelease(payload);
  assert.equal(release.version, '1.10.2');
  assert.equal(release.apk?.url, url);
  assert.equal(await releaseChecksum(release, new AbortController().signal), 'a'.repeat(64));
  assert.equal(newerVersion(release.version, '1.9.9'), true);
  assert.equal(newerVersion(release.version, '1.10.2'), false);
  assert.equal(newerVersion(release.version, '2.0.0'), false);
});

test('une préversion ou un APK non rattaché à la publication ne peut pas être téléchargé', () => {
  assert.throws(() => appRelease({ ...payload, prerelease: true }));
  assert.throws(() => appRelease({ ...payload, tag_name: 'v1.10.2-beta.1' }));
  for (const changes of [{ browser_download_url: 'https://example.com/app.apk' }, { state: 'new' }, { size: 0 }]) {
    assert.equal(appRelease({ ...payload, assets: [{ ...asset, ...changes }] }).apk, undefined);
  }
});
