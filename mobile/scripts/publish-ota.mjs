import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const API_BASE = process.env.API_BASE_URL || 'http://98.130.105.188/api';
const RUNTIME_VERSION = process.env.EXPO_RUNTIME_VERSION || '1.0.0';
const PLATFORM = process.env.EXPO_PLATFORM || 'android';
const NOTES = process.argv.slice(2).join(' ') || `OTA Release ${new Date().toISOString()}`;

const mobileRoot = path.resolve(import.meta.dirname, '..');
const distDir = path.join(mobileRoot, 'dist');

function sha256Base64Url(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('base64url');
}

async function uploadFile(filePath, contentType, folder) {
  const form = new FormData();
  const buf = fs.readFileSync(filePath);
  const blob = new Blob([buf], { type: contentType });
  form.append('file', blob, path.basename(filePath));
  form.append('folder', folder);

  const res = await fetch(`${API_BASE}/upload`, { method: 'POST', body: form });
  if (!res.ok) {
    throw new Error(`Upload failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return { url: data.url, hash: sha256Base64Url(buf) };
}

async function main() {
  console.log(`Exporting Expo JS bundle for ${PLATFORM} (runtime ${RUNTIME_VERSION})...`);
  execSync(`npx expo export --platform ${PLATFORM}`, { cwd: mobileRoot, stdio: 'inherit' });

  const metadataPath = path.join(distDir, 'metadata.json');
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  const platMeta = metadata.fileMetadata?.[PLATFORM];
  if (!platMeta?.bundle) {
    throw new Error(`No exported bundle found for ${PLATFORM} in dist/metadata.json`);
  }

  const folder = `ota/${RUNTIME_VERSION}/${Date.now()}`;
  const bundlePath = path.join(distDir, platMeta.bundle);
  console.log('Uploading JS bundle to AWS S3...');
  const bundleUploaded = await uploadFile(bundlePath, 'application/javascript', folder);

  const uploadedAssets = [];
  for (const asset of platMeta.assets || []) {
    const assetFull = path.join(distDir, asset.path);
    if (!fs.existsSync(assetFull)) continue;
    const ext = asset.ext ? `.${asset.ext}` : '';
    const mime =
      asset.ext === 'png'
        ? 'image/png'
        : asset.ext === 'jpg' || asset.ext === 'jpeg'
        ? 'image/jpeg'
        : asset.ext === 'ttf'
        ? 'font/ttf'
        : 'application/octet-stream';
    const res = await uploadFile(assetFull, mime, `${folder}/assets`);
    uploadedAssets.push({
      hash: res.hash,
      key: path.basename(asset.path),
      contentType: mime,
      fileExtension: ext,
      url: res.url,
    });
  }

  console.log('Registering OTA release on EC2 backend...');
  const pubRes = await fetch(`${API_BASE}/updates/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      runtimeVersion: RUNTIME_VERSION,
      platform: PLATFORM,
      bundleUrl: bundleUploaded.url,
      bundleHash: bundleUploaded.hash,
      bundleKey: path.basename(platMeta.bundle),
      assets: uploadedAssets,
      releaseNotes: NOTES,
    }),
  });
  const pubJson = await pubRes.json();
  if (!pubRes.ok) throw new Error(pubJson.error || 'Publish failed');
  console.log('OTA Release Published:', pubJson.release.id);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
