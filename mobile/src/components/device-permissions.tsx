import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Linking, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { t } from '@/i18n';

type PermissionKey = 'camera' | 'photos' | 'location';
/** `unknown`: hệ điều hành không trả được trạng thái (lỗi đọc quyền). */
type PermissionState = { granted: boolean; canAskAgain: boolean; unknown?: boolean };
type PermissionStates = Partial<Record<PermissionKey, PermissionState>>;
const QUERY_KEY = ['device-permissions'] as const;

const PERMISSIONS: { key: PermissionKey; title: string; detail: string }[] = [
  { key: 'camera', title: t('Máy ảnh'), detail: t('Chụp quần áo và ảnh để thử đồ.') },
  { key: 'photos', title: t('Thư viện ảnh'), detail: t('Chọn ảnh có sẵn để thêm vào tủ đồ.') },
  { key: 'location', title: t('Vị trí'), detail: t('Gợi ý trang phục theo thời tiết nơi bạn ở.') },
];

async function readPermission(key: PermissionKey): Promise<PermissionState> {
  const result = key === 'camera'
    ? await ImagePicker.getCameraPermissionsAsync()
    : key === 'photos'
      ? await ImagePicker.getMediaLibraryPermissionsAsync()
      : await Location.getForegroundPermissionsAsync();
  return { granted: result.granted, canAskAgain: result.canAskAgain };
}

async function requestPermission(key: PermissionKey): Promise<PermissionState> {
  const result = key === 'camera'
    ? await ImagePicker.requestCameraPermissionsAsync()
    : key === 'photos'
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await Location.requestForegroundPermissionsAsync();
  return { granted: result.granted, canAskAgain: result.canAskAgain };
}

/**
 * Trạng thái quyền máy ảnh / thư viện ảnh / vị trí. Chưa hỏi thì xin quyền ngay tại đây;
 * đã từ chối hẳn (hoặc đã cấp mà muốn thu hồi) thì mở Cài đặt của máy.
 * Đọc lại mỗi khi quay về app, vì người dùng có thể vừa đổi quyền trong Cài đặt.
 */
export function DevicePermissions() {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<PermissionKey | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const permissions = useQuery({
    queryKey: QUERY_KEY,
    staleTime: 0,
    // Đọc quyền chỉ hỏi hệ điều hành, không cần mạng.
    networkMode: 'always',
    queryFn: async (): Promise<PermissionStates> => {
      // Đọc lỗi thì đánh dấu "không rõ" (cho mở Cài đặt), không để dòng kẹt ở "Đang kiểm tra…".
      const unknown: PermissionState = { granted: false, canAskAgain: false, unknown: true };
      const entries = await Promise.all(PERMISSIONS.map(async ({ key }) => [key, await readPermission(key).catch(() => unknown)] as const));
      return Object.fromEntries(entries);
    },
  });
  const states = permissions.data ?? {};
  const { refetch } = permissions;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [refetch]);

  const act = async (key: PermissionKey) => {
    const current = states[key];
    setRequestError(null);
    if (!current || current.granted || !current.canAskAgain) {
      void Linking.openSettings().catch(() => setRequestError(t('Không mở được Cài đặt của máy. Hãy mở Cài đặt và đổi quyền cho Fitsy.')));
      return;
    }
    setPending(key);
    try {
      const next = await requestPermission(key);
      queryClient.setQueryData<PermissionStates>(QUERY_KEY, (value) => ({ ...value, [key]: next }));
    } catch {
      setRequestError(t('Không thể xin quyền. Hãy bật trong Cài đặt của máy.'));
      void refetch();
    } finally {
      setPending(null);
    }
  };

  return (
    <View style={{ gap: spacing.md }}>
      {PERMISSIONS.map(({ key, title, detail }) => {
        const state = states[key];
        const status = !state
          ? (permissions.isError ? t('Không kiểm tra được') : t('Đang kiểm tra…'))
          : state.unknown ? t('Không kiểm tra được') : state.granted ? t('Đã cho phép') : state.canAskAgain ? t('Chưa cho phép') : t('Đã từ chối');
        const action = !state
          ? (permissions.isError ? t('Mở Cài đặt') : null)
          : state.granted ? t('Quản lý') : state.canAskAgain ? t('Cho phép') : t('Mở Cài đặt');
        return (
          <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="headline">{title}</AppText>
              <AppText variant="caption">{detail}</AppText>
              <AppText variant="caption" style={{ color: state?.granted ? colors.success : colors.secondaryLabel, fontWeight: '700' }}>{status}</AppText>
            </View>
            {action && (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={`${action}: ${title}`}
                disabled={pending !== null}
                onPress={() => void act(key)}
                scaleTo={0.94}
                style={{
                  minWidth: 96,
                  minHeight: 36,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: spacing.md,
                  borderWidth: 1,
                  borderColor: colors.separator,
                  borderRadius: radius.full,
                  backgroundColor: colors.surface,
                }}>
                {pending === key
                  ? <ActivityIndicator size="small" color={brand.primary}/>
                  : <AppText selectable={false} variant="caption" style={{ color: brand.primary, fontWeight: '800' }}>{action}</AppText>}
              </PressableScale>
            )}
          </View>
        );
      })}
      {requestError && <Notice tone="error" text={requestError}/>}
    </View>
  );
}
