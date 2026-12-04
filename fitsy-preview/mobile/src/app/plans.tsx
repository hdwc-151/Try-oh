import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, RefreshControl, ScrollView, View } from 'react-native';
import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { Notice } from '@/components/notice';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { authStorage } from '@/services/auth-storage';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Plan, PlanSnapshot } from '@/types/api';
import type { BankTransferOrder, PaymentOrder, PaymentProvider } from '../../../src/types/billing';
import { paymentCopy } from '../../../src/shared/account/payment-copy';

export default function PlansRoute() {
  const { session } = useAuth();
  return <PlansContent key={session?.user.id} userId={session?.user.id}/>;
}

function PlansContent({ userId }: { userId?: string }) {
  const { language } = useWardrobeLanguage();
  const copy = paymentCopy[language];
  const brand = useBrandColors();
  const externalBilling = process.env.EXPO_PUBLIC_BILLING_MODE === 'external';
  const queryClient = useQueryClient();
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ['plans'] });
    void queryClient.invalidateQueries({ queryKey: ['credits'] });
  };
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const providers = useQuery({
    queryKey: ['payment-providers'],
    queryFn: () => apiRequest<{ providers: { id: PaymentProvider; available: boolean }[] }>('/api/billing/providers'),
    enabled: externalBilling,
    staleTime: 60_000,
  });
  const [selected, setSelected] = useState<Plan['id']>();
  const [bankOrder, setBankOrder] = useState<BankTransferOrder>();
  const [notice, setNotice] = useState('');
  const awaiting = useRef(false);
  const processing = useRef(false);
  const storageKey = userId ? 'fitsy-bank-order-' + userId : '';
  const money = (amount: number) => new Intl.NumberFormat(language, { style: 'currency', currency: 'VND' }).format(amount);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active' || !awaiting.current) return;
      void queryClient.invalidateQueries({ queryKey: ['plans'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
    });
    return () => subscription.remove();
  }, [queryClient]);

  useEffect(() => {
    if (!externalBilling || !userId || !storageKey) return;
    let active = true;
    void authStorage.getItem(storageKey).then(async id => {
      if (!id || !active) return;
      const order = await apiRequest<PaymentOrder>('/api/billing/orders/' + encodeURIComponent(id), { expectedUserId: userId });
      if (active && order.provider === 'bank_transfer' && order.providerOrderId) {
        setBankOrder({ ...order, reference: order.providerOrderId, bankTransfer: order.bankTransfer ?? null, createdAt: '' });
        setSelected(order.planId);
      }
    }).catch(() => { if (active) setNotice(copy.checkError); });
    return () => { active = false; };
  }, [copy.checkError, externalBilling, storageKey, userId]);

  const checkout = useMutation({
    mutationFn: async (method: PaymentProvider) => {
      if (!externalBilling || !userId || !selected || selected === 'free') return;
      const path = method === 'bank_transfer' ? '/api/billing/bank-transfers' : '/api/billing/checkout';
      const init = { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: selected, provider: method }), expectedUserId: userId };
      if (method === 'bank_transfer') {
        const order = await apiRequest<BankTransferOrder>(path, init);
        setBankOrder(order);
        await authStorage.setItem(storageKey, order.id).catch(() => undefined);
      } else {
        const result = await apiRequest<{ checkoutUrl: string }>(path, init);
        awaiting.current = true;
        await Linking.openURL(result.checkoutUrl);
        setNotice(copy.awaiting);
      }
    },
    onError: () => setNotice(copy.createError),
    onSettled: () => { processing.current = false; },
  });

  const refresh = useMutation({
    mutationFn: () => apiRequest<PaymentOrder>('/api/billing/orders/' + encodeURIComponent(bankOrder?.id ?? ''), { expectedUserId: userId }),
    onSuccess: result => {
      setBankOrder(current => current?.id === result.id ? { ...current, status: result.status } : current);
      if (result.status === 'paid') reload();
    },
    onError: () => setNotice(copy.checkError),
  });

  if (plans.error && !plans.data) return <ScreenError message={copy.checkError} onRetry={() => void plans.refetch()}/>;
  if (!plans.data) return <ScreenLoading variant="cards" label={copy.title + '…'}/>;
  const selectedPlan = plans.data.plans.find(plan => plan.id === selected);
  const bank = bankOrder?.bankTransfer;
  const methodNames: Record<PaymentProvider, string> = { bank_transfer: copy.direct, payos: 'VietQR', momo: 'MoMo' };
  const panel = { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg,
    borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface };
  return <ScrollView contentInsetAdjustmentBehavior="automatic"
    refreshControl={<RefreshControl refreshing={plans.isRefetching} onRefresh={reload} tintColor={brand.primary}/>}
    contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md, backgroundColor: colors.background }}>
    <AppText variant="title">{copy.title}</AppText>
    <AppText variant="subhead">{copy.current} · {plans.data.current.planName}</AppText>
    {[...plans.data.plans].sort((a, b) => a.monthlyPriceVnd - b.monthlyPriceVnd).map(plan => <View key={plan.id}
      style={[panel, selected === plan.id && { borderColor: brand.primary }]}>
      <AppText variant="headline">{plan.name}</AppText>
      <AppText variant="subhead">{plan.monthlyPriceVnd ? money(plan.monthlyPriceVnd) + ' / ' + copy.duration : copy.free}</AppText>
      <AppText variant="caption">{copy.pictures} · {plan.entitlements.imageCredits}</AppText>
      <AppText variant="caption">{copy.wardrobe} · {plan.entitlements.wardrobeItems}</AppText>
      <AppText variant="caption">{copy.outfits} · {plan.entitlements.savedOutfits}</AppText>
      <AppButton title={copy.select + ' ' + plan.name} variant={selected === plan.id ? 'primary' : 'secondary'}
        disabled={checkout.isPending} onPress={() => { setSelected(plan.id); setNotice(''); }}/>
    </View>)}
    {selectedPlan?.id === 'free' && <AppText variant="caption">{copy.freeHint}</AppText>}
    {externalBilling && selectedPlan && selectedPlan.id !== 'free' && <View style={panel}>
      <AppText variant="headline">{copy.methods}</AppText>
      {providers.data?.providers.filter(provider => provider.available).map(provider => <AppButton
        key={provider.id} title={methodNames[provider.id]} variant="secondary" disabled={checkout.isPending}
        onPress={() => {
          if (processing.current) return;
          processing.current = true;
          setNotice('');
          checkout.mutate(provider.id);
        }}/>)}
      {providers.error || (providers.data && !providers.data.providers.some(provider => provider.available))
        ? <AppText variant="caption">{copy.noMethods}</AppText> : null}
    </View>}
    {externalBilling && bankOrder && <View style={panel}>
      <AppText variant="headline">{copy.direct} · {bankOrder.planId.toUpperCase()}</AppText>
      <AppText variant="subhead">{bankOrder.status === 'pending' ? copy.awaiting : bankOrder.status === 'paid' ? copy.paid : copy.ended}</AppText>
      {bank && bankOrder.status === 'pending' && <>
        <AppText variant="caption">{copy.instructions}</AppText>
        {([
          [copy.bank, bank.bankName], [copy.holder, bank.accountName], [copy.number, bank.accountNumber, bank.accountNumber],
          [copy.amount, money(bankOrder.amountVnd), String(bankOrder.amountVnd)], [copy.reference, bankOrder.reference, bankOrder.reference],
        ] as const).map(([label, value, raw]) => <View key={label} style={{ gap: spacing.xs }}>
          <AppText variant="caption">{label}</AppText>
          <AppText variant="subhead" selectable>{value}</AppText>
          {raw && <AppButton title={copy.copy + ' ' + label} variant="secondary" onPress={async () => {
            try { setNotice(await Clipboard.setStringAsync(raw) ? copy.copied : copy.copyFailed); }
            catch { setNotice(copy.copyFailed); }
          }}/>}
        </View>)}
        <AppButton title={copy.refresh} loading={refresh.isPending} onPress={() => refresh.mutate()}/>
      </>}
      <AppButton variant="secondary" title={copy.dismiss} onPress={() => {
        setBankOrder(undefined);
        void authStorage.removeItem(storageKey).catch(() => undefined);
      }}/>
    </View>}
    {!!notice && <Notice tone="info" text={notice}/>}
    <AppButton title={copy.support} variant="secondary" onPress={() => router.push('/settings')}/>
  </ScrollView>;
}
