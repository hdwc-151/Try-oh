import * as Clipboard from 'expo-clipboard';
import { useRef, useState } from 'react';
import { Pressable, View, useColorScheme } from 'react-native';
import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { Notice } from '@/components/notice';
import { TextField } from '@/components/text-field';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { radius, spacing } from '@/theme';
import { accountCopy, deletePhraseMatches, supportContacts, supportTopics, type SupportTopic } from '../../../src/shared/account/account-copy';

function SettingsDisclosure({ title, children, destructive = false, onCollapse, expandedByDefault = false }: {
  title: string;
  children: React.ReactNode;
  destructive?: boolean;
  onCollapse?: () => void;
  expandedByDefault?: boolean;
}) {
  const [open, setOpen] = useState(expandedByDefault);
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#f2f1ed' : '#252624';
  return <View style={{ borderWidth: 1, borderColor: dark ? '#464643' : '#deded8', backgroundColor: dark ? '#20201f' : '#fff', borderRadius: radius.lg }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => {
      if (open) onCollapse?.();
      setOpen(!open);
    }} style={{ justifyContent: 'center', minHeight: 48, paddingHorizontal: spacing.md }}>
      <AppText variant="subhead" style={{ fontWeight: '700', color: destructive ? (dark ? '#fca5a5' : '#a82323') : ink }}>{title}</AppText>
    </Pressable>
    {open && <View style={{ padding: spacing.md, gap: spacing.sm, borderTopWidth: 1, borderColor: dark ? '#464643' : '#deded8' }}>
      {children}
    </View>}
  </View>;
}

export function SupportSettings({ expandedByDefault }: { expandedByDefault?: boolean }) {
  const { language } = useWardrobeLanguage();
  const copy = accountCopy[language];
  const [topic, setTopic] = useState<SupportTopic>('account');
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const ink = useColorScheme() === 'dark' ? '#f2f1ed' : '#252624';
  return <SettingsDisclosure title={copy.support} expandedByDefault={expandedByDefault}>
    <AppText variant="caption" style={{ color: ink }}>{copy.email}{supportContacts.email ? '  ' + supportContacts.email : ''}</AppText>
    <AppText variant="caption" style={{ color: ink }}>{copy.phone}{supportContacts.phone ? '  ' + supportContacts.phone : ''}</AppText>
    <AppText variant="subhead" style={{ color: ink }}>{copy.topic}</AppText>
    <View style={{ gap: spacing.xs }}>
      {supportTopics.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: value === topic }}
        onPress={() => { setTopic(value); setNotice(''); }}
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radius.md,
          borderWidth: 1, borderColor: value === topic ? '#657f69' : '#898982' }}>
        <AppText style={{ color: ink }}>{copy.topics[value]}</AppText>
      </Pressable>)}
    </View>
    <AppText variant="caption" style={{ color: ink }}>{copy.advice[topic]}</AppText>
    <TextField label={copy.draft} value={draft} multiline maxLength={500} onChangeText={value => { setDraft(value); setNotice(''); }}/>
    <AppButton title={copy.copy} variant="secondary" disabled={!draft.trim()} onPress={async () => {
      try {
        const copied = await Clipboard.setStringAsync(copy.topics[topic] + '\n' + draft.trim());
        setNotice(copied ? copy.copied : copy.copyFailed);
      } catch { setNotice(copy.copyFailed); }
    }}/>
    {!!notice && <Notice tone="info" text={notice}/>}
  </SettingsDisclosure>;
}

export function DeleteAccountSettings({ onDelete }: { onDelete: () => Promise<void> }) {
  const { language } = useWardrobeLanguage();
  const copy = accountCopy[language];
  const [confirming, setConfirming] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const dark = useColorScheme() === 'dark';
  function reset() {
    if (running.current) return;
    setConfirming(false);
    setPhrase('');
    setError(false);
  }
  async function submit() {
    if (running.current || !confirming || !deletePhraseMatches(phrase, copy.phrase)) return;
    running.current = true;
    setPending(true);
    setError(false);
    try { await onDelete(); }
    catch { setError(true); }
    finally { running.current = false; setPending(false); }
  }
  return <SettingsDisclosure title={copy.delete} destructive onCollapse={reset}>
    <AppText variant="subhead" style={{ color: dark ? '#fca5a5' : '#a82323' }}>{copy.warning}</AppText>
    {confirming
      ? <>
        <TextField label={copy.enter} value={phrase} onChangeText={setPhrase} autoCorrect={false} maxLength={20} editable={!pending}/>
        <AppButton title={copy.confirm} variant="destructive" loading={pending}
          disabled={!deletePhraseMatches(phrase, copy.phrase) || pending} onPress={() => void submit()}/>
        <AppButton title={copy.cancel} variant="secondary" disabled={pending} onPress={reset}/>
      </>
      : <AppButton title={copy.proceed} variant="secondary" onPress={() => setConfirming(true)}/>}
    {error && <Notice tone="error" text={copy.failed}/>}
  </SettingsDisclosure>;
}
