import { useSyncExternalStore } from 'react';
import { dayNumber } from './words';

const NAME = 'utter';
let state = { words: {}, seen: { everyday: [], strange: [] }, daily: null, welcomed: false };
try { state = { ...state, ...JSON.parse(localStorage.getItem(NAME)) }; } catch { /* first visit */ }
const listeners = new Set();
export const getStore = () => state;
export function setStore(change) {
  state = { ...state, ...change };
  try { localStorage.setItem(NAME, JSON.stringify(state)); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}
export const useStore = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getStore);

const put = (word, entry) => {
  const words = { ...state.words };
  if (entry) words[word] = entry; else delete words[word];
  setStore({ words });
};

export function toggleSaved(word) {
  put(word, state.words[word] ? null : { uses: 0, added: dayNumber(), last: null });
}
// Using a word also saves it. It counts once a day, and tapping again takes it back.
export function toggleUsed(word) {
  const today = dayNumber();
  const e = state.words[word] ?? { uses: 0, added: today, last: null };
  put(word, e.last === today ? { ...e, uses: e.uses - 1, last: e.before ?? null } : { ...e, uses: e.uses + 1, last: today, before: e.last });
}
export const usedToday = (e) => e?.last === dayNumber();

// Saved words come back after 1, then 2, then 4 days, until they have been used three times.
export const GOAL = 3;
export function isDue(e) {
  if (usedToday(e)) return true;
  if (e.uses >= GOAL) return false;
  return e.last === null ? true : dayNumber() - e.last >= [1, 2, 4][e.uses];
}

// Words you have already looked at, by their place in the list. The app doesn't offer these again.
export function markSeen(section, position) {
  if (state.seen[section].includes(position)) return;
  setStore({ seen: { ...state.seen, [section]: [...state.seen[section], position] } });
}
export function nextUnseen(section, from, count) {
  const seen = new Set(state.seen[section]);
  for (let k = 1; k < count; k++) if (!seen.has((from + k) % count)) return (from + k) % count;
  return (from + 1) % count; // everything has been seen, so start again
}
// Where to begin when the app opens: today's word, or the next new one if you have seen it.
export function firstUnseen(section, today, count) {
  return state.seen[section].includes(today) ? nextUnseen(section, today, count) : today;
}
