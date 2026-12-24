import { useSyncExternalStore } from 'react';
import bundled from '../words.json';
import { API, KEY } from './config';

// Everyday words are pastel, strange words are loud. Each word takes the next pair.
const PASTEL = [
  ['#C8D8E7', '#173A5E'], ['#F8F2E2', '#4A3A12'], ['#E0D0DC', '#47224A'], ['#DEE7CE', '#27431E'],
  ['#F4E0DE', '#6B1F2A'], ['#E9F4F2', '#0F4A48'], ['#EDE2D0', '#4E3214'], ['#F4E2E5', '#5E1F45'],
  ['#E7EBCC', '#3C4412'], ['#EFEDE5', '#3B362B'], ['#F4EBE9', '#5C2A22'], ['#F2F2F2', '#1F2430'],
];
const FUNKY = [
  ['#2B3FF2', '#FFE94A'], ['#00C27A', '#10234A'], ['#FF5A1F', '#2A0A3D'], ['#FF8AD8', '#3A0A5E'],
  ['#7A2BF0', '#C8FF6B'], ['#FFD400', '#4A0A5C'], ['#D3123A', '#FFF3C4'], ['#1CC8E8', '#14123A'],
];

const CACHE = 'utter-words';
const WEEK = 7 * 864e5;
const lists = { everyday: [], strange: [] };
const listeners = new Set();
let version = 0;
const load = (rows) => {
  for (const w of rows) lists[w.section][w.position] = w;
  version++;
  listeners.forEach((l) => l());
};
load(bundled);
let checked = 0;
try {
  const saved = JSON.parse(localStorage.getItem(CACHE));
  const whole = (s) => { const own = saved.rows.filter((w) => w.section === s); return own.length >= lists[s].length && own.every((w) => w.position < own.length); };
  if (whole('everyday') && whole('strange')) { load(saved.rows); checked = saved.checked; }
} catch { /* the bundled list is fine */ }
// Screens that show words redraw when new ones arrive.
export const useWords = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => version);

// Asks the database for words we don't have yet. Once a week it reads the whole list again, to pick up corrections.
let busy;
export function refreshWords() {
  busy ??= (async () => {
    const all = Date.now() - checked > WEEK;
    const found = [];
    for (const section of ['everyday', 'strange']) {
      for (let from = all ? 0 : lists[section].length, rows; ; from += rows.length) {
        const res = await fetch(`${API}/rest/v1/words?select=*&section=eq.${section}&position=gte.${from}&order=position&limit=1000`, { headers: { apikey: KEY } });
        if (!res.ok) throw new Error('No answer');
        rows = (await res.json()).filter((w, i) => w.position === from + i);
        found.push(...rows);
        if (rows.length < 1000) break;
      }
    }
    if (all) checked = Date.now();
    if (found.length) load(found);
    localStorage.setItem(CACHE, JSON.stringify({ checked, rows: [...lists.everyday, ...lists.strange] }));
  })().catch(() => { /* offline: the words we have still work */ }).finally(() => { busy = null; });
  return busy;
}

// Tells the server how far you have gone, so it can find more words before you reach the end.
const told = {};
export function reached(section, position) {
  if (position < (told[section] ?? 0) + 5) return;
  told[section] = position;
  fetch(`${API}/rest/v1/rpc/reached`, { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_section: section, p_position: position }) }).catch(() => {});
  if (lists[section].length - position < 60) refreshWords();
}

export const words = (section) => lists[section];
export const colours = (w) => {
  const set = w.section === 'everyday' ? PASTEL : FUNKY;
  const [bg, ink] = set[w.position % set.length];
  return { bg, ink };
};
export const findWord = (name) => [...lists.everyday, ...lists.strange].find((w) => w.word === name);

// The same sum runs on the server, so everyone gets the same word on the same day.
// Day 0 is 17 December 2026, and every day takes the next word on the list.
export const dayNumber = (d = new Date()) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 11, 17)) / 864e5);
export const wordFor = (section, day = dayNumber()) => lists[section][Math.max(0, day) % lists[section].length];
