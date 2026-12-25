import { Capacitor } from '@capacitor/core';
import { API, KEY } from './config';
import { getStore, setStore } from './store';
import { dayNumber, findWord, refreshWords } from './words';
import { planDays } from './you';

export const native = Capacitor.isNativePlatform();
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installed = native || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// iPhones only allow notifications once the app is on the Home Screen.
export const needsHomeScreen = isIOS && !installed;

export const clock = (m) => {
  const h = Math.floor(m / 60);
  return { time: `${(h + 11) % 12 + 1}:${String(m % 60).padStart(2, '0')}`, half: h < 12 ? 'am' : 'pm' };
};

export function message(w) {
  if (w.section === 'strange') return { title: `Today’s strange word: ${w.word}`, body: 'Tap to find out what it means.' };
  return {
    title: w.instead_of.startsWith('very ') ? `Stop saying “${w.instead_of}”` : `A better way to say “${w.instead_of}”`,
    body: `Today’s word is ${w.word}. Tap to see how to use it.`,
  };
}

const BLOCKED = 'Notifications are blocked. Allow them for Utter in your phone’s settings, then try again.';

export async function turnOn(daily) {
  await refreshWords();
  const plan = planDays(daily.section, true);
  if (native) await scheduleOnPhone(daily, plan, true);
  else await subscribe(daily, plan, false);
  setStore({ daily, welcomed: true });
}

export async function turnOff() {
  if (native) await clearPhone();
  else {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) { await call({ off: true, subscription: sub.toJSON() }); await sub.unsubscribe(); }
  }
  setStore({ daily: null, queue: null });
}

// Android app: the phone keeps its own alarms, so this works with no internet.
async function clearPhone() {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
}
async function scheduleOnPhone({ minute }, plan, ask) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let { display } = await LocalNotifications.checkPermissions();
  if (display !== 'granted' && ask) ({ display } = await LocalNotifications.requestPermissions());
  if (display !== 'granted') { if (ask) throw new Error(BLOCKED); return; }
  await LocalNotifications.createChannel({ id: 'daily', name: 'Daily word', importance: 4 });
  await clearPhone();
  const notifications = [];
  for (let i = 0; i < plan.length; i++) {
    const at = new Date();
    at.setDate(at.getDate() + i);
    at.setHours(Math.floor(minute / 60), minute % 60, 0, 0);
    if (at <= new Date()) continue;
    const w = findWord(plan[i]);
    notifications.push({ id: 1000 + i, channelId: 'daily', ...message(w), schedule: { at, allowWhileIdle: true }, smallIcon: 'ic_stat_utter', iconColor: '#2B3FF2', extra: { word: w.word } });
  }
  await LocalNotifications.schedule({ notifications });
}
export async function listen(onOpen) {
  if (!native) return;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  LocalNotifications.addListener('localNotificationActionPerformed', (e) => onOpen(e.notification.extra?.word));
}
// Chooses fresh words for the days ahead. Runs when the app opens and when your answers change.
export async function replan(again = false) {
  const { daily } = getStore();
  if (!daily) return;
  await refreshWords();
  const plan = planDays(daily.section, again);
  if (native) await scheduleOnPhone(daily, plan, false);
  else if (Notification.permission === 'granted') await subscribe(daily, plan, true);
}

// Web app: our server sends the word through the browser's push service.
async function subscribe({ minute, section }, plan, quiet) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('This browser can’t show notifications. Try Chrome or Safari on your phone.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error(BLOCKED);
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { key } = await call();
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  }
  await call({ subscription: sub.toJSON(), minute, section, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, words: plan, day: dayNumber(), quiet });
}
async function call(body) {
  let res;
  try {
    res = await fetch(`${API}/functions/v1/push`, body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(body) }
      : { headers: { apikey: KEY } });
  } catch { throw new Error('You seem to be offline. Connect to the internet and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${data.error || 'The server had a problem'}. Try again in a minute.`);
  return data;
}
