import * as Updates from 'expo-updates';
import { realtimeBus } from '../core/events';

export interface OtaCheckResult {
  isAvailable: boolean;
  applied: boolean;
  message?: string;
}

/**
 * Checks the self-hosted EC2 + S3 OTA endpoint (configured in app.json updates.url)
 * Safely no-ops inside __DEV__ / Expo Go where Updates.isEnabled is false.
 */
export async function checkForBackendOtaUpdate(autoReload = false): Promise<OtaCheckResult> {
  try {
    if (__DEV__ || !Updates.isEnabled) {
      return { isAvailable: false, applied: false, message: 'OTA disabled in dev client' };
    }
    const update = await Updates.checkForUpdateAsync();
    if (!update.isAvailable) {
      return { isAvailable: false, applied: false };
    }
    await Updates.fetchUpdateAsync();
    realtimeBus.emit('APP_UPDATE_READY', { fetchedAt: new Date().toISOString() });
    if (autoReload) {
      await Updates.reloadAsync();
      return { isAvailable: true, applied: true };
    }
    return { isAvailable: true, applied: false, message: 'New app update downloaded' };
  } catch (err: any) {
    console.log('[OTA] Update check skipped:', err?.message || err);
    return { isAvailable: false, applied: false };
  }
}

export async function reloadOtaUpdateNow() {
  try {
    if (!__DEV__ && Updates.isEnabled) {
      await Updates.reloadAsync();
    }
  } catch {}
}
