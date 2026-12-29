const crypto = require('crypto');
const express = require('express');
const router = express.Router();
const OtaRelease = require('../models/OtaRelease');
const { runDailyReminderSweep } = require('../services/reminderScheduler');

/**
 * Self-hosted Expo Updates Protocol v1 manifest endpoint.
 * Mobile clients configured with `updates.url = "http://98.130.105.188/api/updates/manifest"`
 * query this route on launch / foreground to download new JS bundles from S3.
 */
router.get('/manifest', async (req, res) => {
  try {
    const platform = String(req.headers['expo-platform'] || req.query.platform || 'android').toLowerCase();
    const runtimeVersion = String(req.headers['expo-runtime-version'] || req.query.runtimeVersion || '1.0.0');
    const currentUpdateId = req.headers['expo-current-update-id'];

    const latest = await OtaRelease.findOne({
      runtimeVersion,
      platform,
      isActive: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    if (!latest || (currentUpdateId && currentUpdateId === latest.id)) {
      res.set('expo-protocol-version', '1');
      res.set('expo-sfv-version', '0');
      return res.status(204).end();
    }

    const manifest = {
      id: latest.id,
      createdAt: latest.createdAt,
      runtimeVersion: latest.runtimeVersion,
      launchAsset: {
        hash: latest.bundleHash,
        key: latest.bundleKey,
        contentType: 'application/javascript',
        url: latest.bundleUrl,
      },
      assets: (latest.assets || []).map((a) => ({
        hash: a.hash,
        key: a.key,
        contentType: a.contentType || 'application/octet-stream',
        fileExtension: a.fileExtension || '',
        url: a.url,
      })),
      metadata: {
        releaseNotes: latest.releaseNotes || '',
      },
      extra: {
        expoClient: {
          name: 'AKR Credit Capital',
          slug: 'akr-credit-capital',
        },
      },
    };

    res.set('expo-protocol-version', '1');
    res.set('expo-sfv-version', '0');
    res.set('cache-control', 'private, max-age=0');
    res.set('content-type', 'application/json; charset=utf-8');
    return res.status(200).json(manifest);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// List published OTA releases
router.get('/releases', async (req, res) => {
  try {
    const releases = await OtaRelease.find({}).sort({ createdAt: -1 }).limit(25).lean();
    return res.json(releases);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Publish a new S3-backed Expo OTA bundle release
router.post('/publish', async (req, res) => {
  try {
    const {
      runtimeVersion = '1.0.0',
      platform = 'android',
      bundleUrl,
      bundleHash,
      bundleKey,
      assets = [],
      releaseNotes = '',
    } = req.body || {};

    if (!bundleUrl || !bundleHash || !bundleKey) {
      return res.status(400).json({ error: 'bundleUrl, bundleHash, and bundleKey are required.' });
    }

    await OtaRelease.updateMany({ runtimeVersion, platform, isActive: true }, { $set: { isActive: false } });

    const release = await OtaRelease.create({
      id: crypto.randomUUID(),
      runtimeVersion,
      platform,
      bundleUrl,
      bundleHash,
      bundleKey,
      assets,
      releaseNotes,
      isActive: true,
      createdAt: new Date().toISOString(),
    });

    return res.status(201).json({ success: true, release });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Rollback to a specific release ID
router.post('/rollback/:id', async (req, res) => {
  try {
    const target = await OtaRelease.findOne({ id: req.params.id });
    if (!target) return res.status(404).json({ error: 'Release not found.' });

    await OtaRelease.updateMany(
      { runtimeVersion: target.runtimeVersion, platform: target.platform, isActive: true },
      { $set: { isActive: false } }
    );
    target.isActive = true;
    await target.save();
    return res.json({ success: true, release: target });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Manual trigger endpoint to run due/overdue reminder check on demand
router.post('/run-reminders', async (req, res) => {
  const result = await runDailyReminderSweep(true);
  return res.json(result);
});

module.exports = router;
