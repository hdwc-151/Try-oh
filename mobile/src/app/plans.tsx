import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { ApiError, apiRequest } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Plan, PlanSnapshot } from '@/types/api';
import { appLocale, t } from '@/i18n';

type CheckoutProvider = 'payos' | 'momo';
/** Phần đơn thanh toán cần đọc (khớp PaymentOrder ở server/billing/types.ts). */
type PaymentOrderStatus = { id: string; status: 'pending' | 'paid' | 'failed' | 'cancelled' };
/** Trạng thái đơn vừa mở trang thanh toán: chờ người dùng quay lại, đang kiểm tra, hoặc kết quả. */
type PaymentPhase = 'waiting' | 'checking' | 'paid' | 'failed' | 'slow';

/** Giống web: kiểm tra đơn 15 lần, mỗi lần cách 2 giây, sau khi người dùng quay lại app. */
const ORDER_CHECK_ATTEMPTS = 15;
const ORDER_CHECK_INTERVAL_MS = 2_000;

export default function PlansRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const externalBilling = process.env.EXPO_PUBLIC_BILLING_MODE === 'external';
  const queryClient = useQueryClient();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  // Đơn vừa mở trang thanh toán (cổng chưa đưa người dùng tự quay lại app: họ tự chuyển về Fitsy).
  const [payment, setPayment] = useState<{ orderId: string; phase: PaymentPhase } | null>(null);
  const paymentRef = useRef(payment);
  useEffect(() => { paymentRef.current = payment; }, [payment]);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentCancelled, setPaymentCancelled] = useState(false);
  // Mỗi lượt kiểm tra một số; lượt mới (quay lại app lần nữa, kéo tải lại) thì lượt cũ dừng.
  const checkRunRef = useRef(0);
  useEffect(() => () => { checkRunRef.current += 1; }, []);

  const checkOrder = useCallback((orderId: string) => {
    const run = ++checkRunRef.current;
    setPaymentError(null);
    setPaymentCancelled(false);
    setPayment({ orderId, phase: 'checking' });
    void (async () => {
      for (let attempt = 0; attempt < ORDER_CHECK_ATTEMPTS; attempt += 1) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, ORDER_CHECK_INTERVAL_MS));
        if (run !== checkRunRef.current) return;
        try {
          const order = await apiRequest<PaymentOrderStatus>('/api/billing/orders/' + encodeURIComponent(orderId), { timeoutMs: 10_000 });
          if (run !== checkRunRef.current) return;
          if (order.status === 'paid') {
            setPayment({ orderId, phase: 'paid' });
            void queryClient.invalidateQueries({ queryKey: ['plans'] });
            void queryClient.invalidateQueries({ queryKey: ['credits'] });
            return;
          }
          if (order.status === 'failed' || order.status === 'cancelled') {
            setPayment({ orderId, phase: 'failed' });
            return;
          }
        } catch (error) {
          if (run !== checkRunRef.current) return;
          // Đơn không thuộc tài khoản này / không còn: dừng hẳn. Lỗi mạng thì thử lại lượt sau.
          if (error instanceof ApiError && error.status === 404) {
            setPayment(null);
            setPaymentError(error.message);
            return;
          }
        }
      }
      if (run === checkRunRef.current) setPayment({ orderId, phase: 'slow' });
    })();
  }, [queryClient]);

  // Quay lại app sau khi thanh toán ở trình duyệt/MoMo: kiểm tra đơn tới khi có kết quả, đồng thời tải lại
  // gói và lượt ngay, không đợi hết hạn cache.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      const current = paymentRef.current;
      if (state !== 'active' || !current || (current.phase !== 'waiting' && current.phase !== 'slow')) return;
      void queryClient.invalidateQueries({ queryKey: ['plans'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      checkOrder(current.orderId);
    });
    return () => subscription.remove();
  }, [queryClient, checkOrder]);
  // Trang web /goi-dang-ky mở lại app bằng fitsy://plans?payment=…&order=… sau khi thanh toán (máy chủ đã gắn app=1).
  const returned = useLocalSearchParams<{ payment?: string; order?: string }>();
  const returnedPayment = returned.payment;
  const returnedOrder = returned.order;
  useEffect(() => {
    if (!returnedOrder || (returnedPayment !== 'pending' && returnedPayment !== 'cancelled')) return;
    // Huỷ: chỉ dừng lượt kiểm tra đang chạy; thông báo huỷ đặt ngay lúc vẽ (cancelKey bên dưới).
    if (returnedPayment === 'cancelled') {
      checkRunRef.current += 1;
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ['plans'] });
    void queryClient.invalidateQueries({ queryKey: ['credits'] });
    // Chạy sau lượt vẽ: checkOrder đổi state của màn.
    const timer = setTimeout(() => checkOrder(returnedOrder), 0);
    return () => clearTimeout(timer);
  }, [returnedPayment, returnedOrder, queryClient, checkOrder]);
  const cancelKey = returnedPayment === 'cancelled' && returnedOrder ? returnedOrder : null;
  const [cancelHandled, setCancelHandled] = useState<string | null>(null);
  if (cancelKey && cancelKey !== cancelHandled) {
    setCancelHandled(cancelKey);
    setPayment(null);
    setPaymentCancelled(true);
  }
  const checkout = useMutation({
    mutationFn: ({ planId, provider }: { planId: Plan['id']; provider: CheckoutProvider }) => apiRequest<{ orderId: string; checkoutUrl: string }>('/api/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // returnTo 'app': cổng thanh toán xong quay về trang web, trang đó mở lại app (fitsy://plans).
      body: JSON.stringify({ planId, provider, returnTo: 'app' }),
    }),
    onMutate: () => {
      checkRunRef.current += 1;
      setPaymentCancelled(false);
      setPayment(null);
      setPaymentError(null);
    },
    onSuccess: async ({ orderId, checkoutUrl }) => {
      setPayment({ orderId, phase: 'waiting' });
      try {
        await Linking.openURL(checkoutUrl);
      } catch {
        // Không có ứng dụng nào mở được trang thanh toán: báo rõ, không để người dùng chờ vô ích.
        setPayment(null);
        setPaymentError(t('Không mở được trang mua. Vui lòng thử lại.'));
      }
    },
  });
  const refresh = () => {
    void plans.refetch();
    // Đơn còn đang chờ: kéo tải lại thì kiểm tra lại đơn.
    if (payment && (payment.phase === 'waiting' || payment.phase === 'slow')) checkOrder(payment.orderId);
  };
  const paymentNotice: { tone: 'info' | 'success' | 'error'; text: string } | null = !payment ? null
    : payment.phase === 'waiting'
      ? { tone: 'info', text: t('Hoàn tất thanh toán, Fitsy sẽ tự mở lại và cập nhật gói. Nếu chưa thấy, hãy tự quay lại Fitsy rồi kéo xuống để tải lại.') }
      : payment.phase === 'checking'
        ? { tone: 'info', text: t('Đang xác nhận thanh toán…') }
        : payment.phase === 'paid'
          ? { tone: 'success', text: t('Thanh toán thành công. Gói của bạn đã được kích hoạt.') }
          : payment.phase === 'failed'
            ? { tone: 'error', text: t('Thanh toán chưa thành công. Bạn có thể thử lại bằng VietQR hoặc MoMo.') }
            : { tone: 'info', text: t('Giao dịch đang được xử lý. Kéo xuống để kiểm tra lại sau ít phút.') };

  if (plans.error && plans.data === undefined) return <ScreenError message={plans.error instanceof Error ? plans.error.message : t('Không thể tải các gói.')} onRetry={() => void plans.refetch()}/>;
  if (plans.data === undefined) return <ScreenLoading variant="cards" label={t('Đang tải các gói…')}/>;

  return <ScrollView
    contentInsetAdjustmentBehavior="automatic"
    refreshControl={<RefreshControl refreshing={plans.isRefetching} onRefresh={refresh} tintColor={brand.primary}/>}
    contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md, backgroundColor: colors.background }}>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="title">{t('Chọn gói phù hợp')}</AppText>
      <AppText variant="subhead">{externalBilling ? t('Thanh toán qua VietQR hoặc MoMo. Gói được kích hoạt khi hệ thống nhận webhook thành công.') : t('Xem quyền lợi và gói hiện đang sử dụng trên tài khoản của bạn.')}</AppText>
    </View>
    {checkout.error && <Notice tone="error" text={checkout.error instanceof Error ? checkout.error.message : t('Không thể tạo giao dịch.')}/>}
    {paymentError && <Notice tone="error" text={paymentError}/>}
    {paymentCancelled && <Notice tone="info" text={t('Bạn đã hủy thanh toán. Gói hiện tại không thay đổi.')}/>}
    {paymentNotice && <Notice key={paymentNotice.text} tone={paymentNotice.tone} text={paymentNotice.text}/>}
    {plans.data.plans.map((plan, index) => {
      const current = plans.data.current.planId === plan.id && !plans.data.current.unlimited;
      const busy = checkout.isPending && checkout.variables?.planId === plan.id;
      return <Animated.View key={plan.id} entering={FadeIn.duration(240).delay(index * 50)} style={{ gap: spacing.md, padding: spacing.lg, borderWidth: plan.recommended ? 2 : 1, borderColor: plan.recommended ? colors.success : colors.separator, borderRadius: radius.xl, backgroundColor: plan.recommended ? brand.secondary : colors.surface }}>
        <View style={{ gap: spacing.xs }}>
          <AppText variant="caption" style={{ color: colors.success, fontWeight: '800' }}>{current ? t('ĐANG SỬ DỤNG') : plan.recommended ? t('ĐỀ XUẤT') : t('GÓI ĐĂNG KÝ')}</AppText>
          <AppText variant="title">{plan.name}</AppText>
          <AppText variant="subhead">{t(plan.description)}</AppText>
          <AppText variant="headline">{plan.monthlyPriceVnd === 0 ? t('Miễn phí') : plan.monthlyPriceVnd.toLocaleString(appLocale()) + t('đ / tháng')}</AppText>
        </View>
        <View style={{ gap: spacing.xs }}>
          {[...plan.highlights, t('Tối đa {0} ảnh mỗi lần thử đồ: ảnh toàn thân + {1} món', plan.entitlements.selectedGarments + 1, plan.entitlements.selectedGarments)].map((highlight) => <View key={highlight} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}>
            <View style={{ marginTop: 1 }}><AppIcon name="check" size={16} color={colors.success}/></View>
            <AppText variant="subhead" style={{ flex: 1 }}>{t(highlight)}</AppText>
          </View>)}
        </View>
        {externalBilling && plan.id !== 'free' && !current && <>
          <AppButton title={t('Thanh toán VietQR')} loading={busy && checkout.variables?.provider === 'payos'} disabled={checkout.isPending} onPress={() => checkout.mutate({ planId: plan.id, provider: 'payos' })}/>
          <AppButton title={t('Thanh toán MoMo')} variant="secondary" loading={busy && checkout.variables?.provider === 'momo'} disabled={checkout.isPending} onPress={() => checkout.mutate({ planId: plan.id, provider: 'momo' })}/>
        </>}
        {current && <View style={{ padding: spacing.sm, alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.successBackground }}><AppText variant="subhead" style={{ color: colors.success, fontWeight: '700' }}>{t('Gói hiện tại')}</AppText></View>}
      </Animated.View>;
    })}
  </ScrollView>;
}
