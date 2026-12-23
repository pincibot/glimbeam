import { Capacitor } from '@capacitor/core';

/** Things only the store apps have: Android's back button and vibration on iPhone. */
export const isNative = Capacitor.isNativePlatform();
export async function startNative() {
  if (!isNative) return;
  const { App } = await import('@capacitor/app');
  await App.addListener('backButton', () => {
    const dialogs = document.querySelectorAll('dialog[open]'), top = dialogs[dialogs.length - 1];
    if (top) { top.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
    const back = document.querySelector<HTMLButtonElement>('[data-back]');
    if (back) back.click(); else void App.minimizeApp();
  });
}
export async function nativeBuzz(strong: boolean) {
  try { const { Haptics, ImpactStyle } = await import('@capacitor/haptics'); await Haptics.impact({ style: strong ? ImpactStyle.Medium : ImpactStyle.Light }); } catch { /* no motor */ }
}
