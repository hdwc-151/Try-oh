import * as Location from 'expo-location';

import type { SavedPlace } from '@/services/device-store';
import { t } from '@/i18n';

export type LocateResult =
  | { ok: true; place: SavedPlace }
  | { ok: false; reason: 'denied' | 'blocked' | 'off' | 'failed' };

/** Làm tròn ~1 km: đủ cho dự báo thời tiết, không lưu vị trí chính xác của người dùng. */
const round = (value: number) => Math.round(value * 100) / 100;

/** GPS có thể treo (trong nhà, máy yếu): quá hạn thì coi như không lấy được, để thẻ thời tiết không chờ mãi. */
const POSITION_TIMEOUT_MS = 10_000;
const GEOCODE_TIMEOUT_MS = 5_000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function placeName(latitude: number, longitude: number): Promise<string> {
  try {
    const [address] = await withTimeout(Location.reverseGeocodeAsync({ latitude, longitude }), GEOCODE_TIMEOUT_MS);
    return address?.city || address?.subregion || address?.region || address?.district || t('Vị trí của bạn');
  } catch {
    return t('Vị trí của bạn');
  }
}

/**
 * Lấy vị trí cho thẻ thời tiết. `prompt: false` chỉ dùng khi đã được cấp quyền từ trước
 * (mở app không bật hộp thoại xin quyền); `prompt: true` khi người dùng bấm "Vị trí hiện tại".
 */
export async function locateForWeather({ prompt }: { prompt: boolean }): Promise<LocateResult> {
  try {
    let permission = await Location.getForegroundPermissionsAsync();
    if (!permission.granted) {
      if (!prompt) return { ok: false, reason: 'denied' };
      if (!permission.canAskAgain) return { ok: false, reason: 'blocked' };
      permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return { ok: false, reason: permission.canAskAgain ? 'denied' : 'blocked' };
    }
    if (!(await Location.hasServicesEnabledAsync())) return { ok: false, reason: 'off' };
    // Vị trí cũ trong vòng 1 giờ là đủ cho thời tiết, lấy nhanh và đỡ pin hơn bật GPS.
    // Chỉ giới hạn thời gian bước lấy toạ độ; hộp thoại xin quyền ở trên thì chờ người dùng quyết định.
    const position = await withTimeout(
      (async () => await Location.getLastKnownPositionAsync({ maxAge: 60 * 60_000 })
        ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }))(),
      POSITION_TIMEOUT_MS,
    );
    const latitude = round(position.coords.latitude);
    const longitude = round(position.coords.longitude);
    return { ok: true, place: { name: await placeName(latitude, longitude), latitude, longitude, savedAt: Date.now() } };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export const LOCATE_ERROR: Record<Exclude<LocateResult, { ok: true }>['reason'], string> = {
  denied: t('Bạn chưa cho phép dùng vị trí. Đang dùng thành phố đã chọn.'),
  blocked: t('Quyền vị trí đang tắt. Bật lại trong Cài đặt của máy để dùng vị trí hiện tại.'),
  off: t('Dịch vụ định vị đang tắt. Bật định vị rồi thử lại.'),
  failed: t('Chưa lấy được vị trí. Thử lại sau nhé.'),
};
