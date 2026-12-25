// Chooses words for one person. All of this stays on the phone: no account, no tracking.
import { getStore, setStore } from './store';
import { dayNumber, words } from './words';

export const GOALS = [
  ['speak', 'Speak with confidence', ['feelings', 'people', 'daily']],
  ['interviews', 'Do well in interviews', ['work', 'people']],
  ['write', 'Write better', ['arts', 'work']],
  ['exams', 'Prepare for exams', ['work', 'nature']],
  ['fun', 'Just enjoy new words', ['fun', 'arts']],
];
export const TOPICS = [
  ['feelings', 'Feelings'], ['people', 'People'], ['work', 'Work and study'], ['daily', 'Everyday life'],
  ['nature', 'Nature'], ['food', 'Food'], ['arts', 'Music, films and books'], ['fun', 'Silly words'],
];
// From common to rare. Knowing more of them means starting with harder words.
export const CHECK = ['borrow', 'fragile', 'generous', 'reluctant', 'sincere', 'vivid', 'candid', 'meticulous', 'eloquent', 'obstinate', 'ephemeral', 'quixotic'];
export const LEVELS = ['Finding your feet', 'Getting going', 'Confident', 'Strong', 'Word lover'];
export const levelFrom = (known) => 1 + (4 * known) / CHECK.length;
export const levelName = (level) => LEVELS[Math.min(4, Math.max(0, Math.round(level) - 1))];
export const topicName = (id) => TOPICS.find(([t]) => t === id)?.[1].toLowerCase();

// The same word always gets the same nudge, so the order is mixed but steady.
const nudge = (name) => { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 9973; return h / 9973; };

function score(w) {
  const { profile, likes } = getStore();
  const topics = w.topics ?? [];
  let s = nudge(w.word);
  if (!profile) return s - w.position * 0.05;
  s -= 0.9 * Math.abs((w.level ?? 3) - (profile.level + 0.4)); // a small stretch above where you are
  if (topics.some((t) => profile.topics.includes(t))) s += 1.6;
  const wanted = GOALS.filter(([id]) => profile.goals.includes(id)).flatMap(([, , t]) => t);
  if (topics.some((t) => wanted.includes(t))) s += 0.7;
  s += Math.min(1, topics.reduce((sum, t) => sum + (likes[t] ?? 0), 0) * 0.15);
  if (!topics.length) s -= 0.8;
  return s;
}
const ranked = (list) => list.map((w) => [score(w), w]).sort((a, b) => b[0] - a[0]).map(([, w]) => w);

// The best word you have not seen. Words waiting for your next two weeks of notifications are kept back.
export function pickNext(section, from) {
  const { seen, queue } = getStore();
  const done = new Set(seen[section]);
  const soon = new Set(queue?.section === section ? queue.words.slice(Math.max(0, dayNumber() - queue.day), dayNumber() - queue.day + 14) : []);
  const left = words(section).filter((w) => w.position !== from && !done.has(w.position));
  const [best] = ranked(left.filter((w) => !soon.has(w.word)));
  return (best ?? ranked(left)[0])?.position ?? (from + 1) % words(section).length;
}

// Your daily words for the next 60 days, chosen now and improved each time the app opens.
export function planDays(section, again) {
  const today = dayNumber();
  const { queue, seen } = getStore();
  const done = new Set(seen[section]);
  const list = words(section);
  const same = queue && queue.section === section;
  const kept = same ? queue.words.slice(Math.max(0, today - queue.day)) : [];
  // Today's word never changes once chosen, even after you have read it.
  const plan = kept.slice(0, 1);
  if (!again) for (const name of kept.slice(1)) if (list.some((w) => w.word === name && !done.has(w.position))) plan.push(name);
  const used = new Set(plan);
  for (const w of ranked(list.filter((x) => !done.has(x.position)))) {
    if (plan.length >= 60) break;
    if (!used.has(w.word)) plan.push(w.word);
  }
  setStore({ queue: { section, day: today, words: plan } });
  return plan;
}

// Today's word: the one in your notification, or the best new one for today.
export function todayWord(section) {
  const today = dayNumber();
  const { queue, today: chosen } = getStore();
  const list = words(section);
  const find = (name) => list.find((w) => w.word === name);
  const planned = queue?.section === section && find(queue.words[today - queue.day]);
  if (planned) return planned;
  const already = chosen?.day === today && find(chosen[section]);
  if (already) return already;
  const w = list[pickNext(section, -1)];
  setStore({ today: { ...(chosen?.day === today ? chosen : {}), day: today, [section]: w.word } });
  return w;
}

// The app keeps learning from what you do.
export function learn(word, what) {
  const { likes, profile, known } = getStore();
  if (what === 'liked') {
    const next = { ...likes };
    for (const t of word.topics ?? []) next[t] = (next[t] ?? 0) + 1;
    setStore({ likes: next });
  } else if (what === 'known' && !known.includes(word.word)) {
    const step = (word.level ?? 3) >= (profile?.level ?? 3) ? 0.15 : 0.05;
    setStore({ known: [...known, word.word], profile: profile && { ...profile, level: Math.min(5, profile.level + step) } });
  }
}
export function reason(word) {
  const { profile } = getStore();
  const t = (word.topics ?? []).find((x) => profile?.topics.includes(x));
  return t ? `Because you like ${topicName(t)}` : null;
}
