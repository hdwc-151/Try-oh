import { useEffect, useSyncExternalStore } from 'react';
import { authStorage } from '@/services/auth-storage';
import { isWardrobeLanguage, type WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';

const key = 'fitsy.wardrobe-language';
let language: WardrobeLanguage = 'vi';
let initialized = false;
let reading = false;
let pendingWrite = Promise.resolve();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(next: WardrobeLanguage) {
  language = next;
  listeners.forEach(listener => listener());
}

export function useWardrobeLanguage() {
  const selected = useSyncExternalStore(subscribe, () => language, () => language);
  useEffect(() => {
    if (initialized || reading) return;
    reading = true;
    void authStorage.getItem(key).then(saved => {
      if (initialized) return;
      initialized = true;
      if (isWardrobeLanguage(saved)) publish(saved);
    }).catch(() => { initialized = true; });
  }, []);
  return {
    language: selected,
    setLanguage(next: WardrobeLanguage) {
      initialized = true;
      publish(next);
      pendingWrite = pendingWrite.then(() => authStorage.setItem(key, next)).catch(() => undefined);
    },
  };
}
