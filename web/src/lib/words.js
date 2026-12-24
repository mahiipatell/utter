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
let lists;
const load = (rows) => {
  const pick = (s) => rows.filter((w) => w.section === s).sort((a, b) => a.position - b.position);
  lists = { everyday: pick('everyday'), strange: pick('strange') };
};
load(bundled);
try {
  const saved = JSON.parse(localStorage.getItem(CACHE));
  if (saved?.length >= bundled.length) load(saved);
} catch { /* the bundled list is fine */ }

// New words added to the database show up the next time the app opens.
export async function refreshWords() {
  try {
    const res = await fetch(`${API}/rest/v1/words?select=*`, { headers: { apikey: KEY } });
    const rows = await res.json();
    if (res.ok && rows.length >= bundled.length) localStorage.setItem(CACHE, JSON.stringify(rows));
  } catch { /* offline */ }
}

export const words = (section) => lists[section];
export const colours = (w) => {
  const set = w.section === 'everyday' ? PASTEL : FUNKY;
  const [bg, ink] = set[w.position % set.length];
  return { bg, ink };
};
export const findWord = (name) => [...lists.everyday, ...lists.strange].find((w) => w.word === name);

// The same sum runs on the server, so everyone gets the same word on the same day.
export const dayNumber = (d = new Date()) => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2026, 0, 1)) / 864e5);
export const wordFor = (section, day = dayNumber()) => lists[section][day % lists[section].length];
