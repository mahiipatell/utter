import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import WordArt from './WordArt';
import You from './You';
import { APK } from './lib/config';
import { clock, installed, listen, native, needsHomeScreen, replan, turnOff, turnOn } from './lib/daily';
import { SCALE } from './lib/scale';
import { prepare, speak } from './lib/speak';
import { getStore, GOAL, isDue, markSeen, setStore, toggleSaved, toggleUsed, usedToday, useStore } from './lib/store';
import { colours, findWord, reached, refreshWords, useWords, words } from './lib/words';
import { learn, levelName, pickNext, reason, todayWord } from './lib/you';

const Icon = ({ d, size = 20 }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    {d.map((p) => <path key={p} d={p} />)}
  </svg>
);
const SPEAKER = ['M11 5 6 9H3v6h3l5 4z', 'M15.5 9a4 4 0 0 1 0 6', 'M18.5 6a8 8 0 0 1 0 12'];
const ANDROID = /Android/.test(navigator.userAgent);

// Matches the phone's status bar to the screen behind it.
function paint(bg, darkText) {
  document.querySelector('meta[name=theme-color]').content = bg;
  document.documentElement.style.background = bg;
  if (native) import('@capacitor/core').then(({ SystemBars }) => SystemBars?.setStyle({ style: darkText ? 'LIGHT' : 'DARK' })).catch(() => {});
}
const isLight = (hex) => { const n = parseInt(hex.slice(1), 16); return (n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 140; };

export default function App() {
  useWords();
  const [screen, setScreen] = useState(getStore().profile ? 'words' : 'you');
  const [section, setSection] = useState('everyday');
  // The words shown since the app opened, and which one is on screen. Swiping down walks back through them.
  const [trail, setTrail] = useState(() => ({ everyday: { list: [begin('everyday')], i: 0 }, strange: { list: [begin('strange')], i: 0 } }));
  const show = (s, position) => setTrail((t) => {
    const { list, i } = t[s];
    return list[i] === position ? t : { ...t, [s]: { list: [...list.slice(0, i + 1), position], i: i + 1 } };
  });
  const move = (s, dir, position) => setTrail((t) => {
    const { list, i } = t[s];
    if (list[i + dir] === position) return { ...t, [s]: { list, i: i + dir } };
    return { ...t, [s]: dir > 0 ? { list: [...list.slice(0, i + 1), position], i: i + 1 } : { list: [position, ...list], i: 0 } };
  });
  const opened = useRef(0);

  const openWord = async (name) => {
    if (name) opened.current = Date.now();
    if (name && !findWord(name)) await refreshWords();
    const w = findWord(name);
    if (!w) return;
    setSection(w.section);
    show(w.section, w.position);
    setScreen('words');
  };

  useEffect(() => {
    refreshWords();
    const fromLink = (href) => openWord(new URL(href).searchParams.get('word'));
    if (location.search) { fromLink(location.href); history.replaceState(null, '', '/'); }
    const heard = (e) => { if (e.data?.open) fromLink(e.data.open); };
    navigator.serviceWorker?.addEventListener('message', heard);
    listen(openWord).catch(() => {});
    replan().catch(() => {});
    return () => navigator.serviceWorker?.removeEventListener('message', heard);
  }, []);

  // Coming back to the app counts as opening it: show a new word, unless a notification is opening its own.
  useEffect(() => {
    let left = 0;
    const change = () => {
      if (document.hidden) { left = Date.now(); return; }
      if (!left || Date.now() - left < 2000 || Date.now() - opened.current < 2000) return;
      refreshWords();
      replan().catch(() => {});
      for (const s of ['everyday', 'strange']) show(s, begin(s));
    };
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);

  useEffect(() => {
    if (!native) return;
    let handle;
    import('@capacitor/app').then(async ({ App: Phone }) => {
      handle = await Phone.addListener('backButton', () => (screen === 'words' ? Phone.exitApp() : setScreen('words')));
    });
    return () => handle?.remove();
  }, [screen]);

  useEffect(() => { if (screen === 'setup' || screen === 'mine') paint('#F2F2F2', true); }, [screen]);

  // New answers mean new words, starting now.
  const answered = (s) => {
    setStore({ today: null });
    setSection(s);
    for (const x of ['everyday', 'strange']) show(x, pickNext(x, -1));
    replan(true).catch(() => {});
    setScreen(getStore().welcomed ? 'words' : 'setup');
  };
  const skipped = () => {
    if (!getStore().profile) setStore({ profile: { name: '', goals: [], topics: [], checked: [], level: 2 } });
    setScreen(getStore().welcomed ? 'words' : 'setup');
  };

  if (screen === 'you') return <You paint={paint} onDone={answered} onSkip={skipped} />;
  if (screen === 'setup') return <Setup onDone={(s) => { if (s) setSection(s); setScreen('words'); }} />;
  if (screen === 'mine') return <MyWords onBack={() => setScreen('words')} onOpen={openWord} onDaily={() => setScreen('setup')} onYou={() => setScreen('you')} />;
  return <Deck key={section} section={section} trail={trail[section]} onMove={(dir, position) => move(section, dir, position)} onSection={setSection} onMine={() => setScreen('mine')} />;
}

// The word to start with: today's, or the next new one if you have already seen it.
const begin = (section) => {
  const { position } = todayWord(section);
  return getStore().seen[section].includes(position) ? pickNext(section, position) : position;
};

function Deck({ section, trail, onMove, onSection, onMine }) {
  const list = words(section);
  const n = list.length;
  const prev = useRef(null), cur = useRef(null);
  const drag = useRef(null), busy = useRef(false), lastWheel = useRef(0);
  const index = trail.list[trail.i];
  const word = list[index];
  const before = trail.list[trail.i - 1] ?? (index - 1 + n) % n;
  const after = trail.list[trail.i + 1] ?? pickNext(section, index);
  const around = [list[before], word, list[after]];

  useLayoutEffect(() => {
    for (const el of [prev.current, cur.current]) el.style.transition = 'none';
    prev.current.style.transform = 'translateY(-100%)';
    cur.current.style.transform = 'none';
    busy.current = false;
    const { bg } = colours(word);
    paint(bg, isLight(bg));
    around.forEach((w) => prepare(w.word));
    markSeen(section, index);
    reached(section, getStore().seen[section].length);
  }, [index]);

  // The top card slides away to show the next one, or the last one slides back over it.
  const place = (dy) => {
    cur.current.style.transform = dy < 0 ? `translateY(${dy}px)` : 'none';
    prev.current.style.transform = dy > 0 ? `translateY(calc(-100% + ${dy}px))` : 'translateY(-100%)';
  };
  const settle = (dir) => {
    if (busy.current) return;
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 320;
    for (const el of [prev.current, cur.current]) el.style.transition = `transform ${ms}ms cubic-bezier(.2,.8,.2,1)`;
    if (!dir) return place(0);
    busy.current = true;
    if (dir > 0) cur.current.style.transform = 'translateY(-102%)';
    else prev.current.style.transform = 'none';
    setTimeout(() => onMove(dir, dir > 0 ? after : before), ms);
  };

  const down = (e) => {
    if (busy.current || (e.pointerType === 'mouse' && e.button)) return;
    drag.current = { y: e.clientY, t: performance.now(), id: e.pointerId, on: false };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) < 8) return;
      d.on = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      for (const el of [prev.current, cur.current]) el.style.transition = 'none';
    }
    place(dy / SCALE);
  };
  const up = (e) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    const dy = e.clientY - d.y;
    const quick = Math.abs(dy) / (performance.now() - d.t) > 0.4 && Math.abs(dy) > 24;
    settle(e.type === 'pointerup' && (quick || Math.abs(dy) > 110) ? (dy < 0 ? 1 : -1) : 0);
    // The browser may still fire a click where the swipe ended.
    const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, { capture: true }), 50);
  };
  const wheel = (e) => {
    if (Math.abs(e.deltaY) < 20 || performance.now() - lastWheel.current < 650) return;
    lastWheel.current = performance.now();
    settle(e.deltaY > 0 ? 1 : -1);
  };
  useEffect(() => {
    const key = (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); settle(e.key === 'ArrowDown' ? 1 : -1); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const card = (w, i) => <Card word={w} next={i === 1 ? around[2] : i === 0 ? word : around[1]} live={i === 1} onSection={onSection} onMine={onMine} onNext={() => settle(1)} />;
  return (
    <main className="deck" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onWheel={wheel}>
      <div className="slot" key={around[2].word}>{card(around[2], 2)}</div>
      <div className="slot" key={word.word} ref={cur}>{card(word, 1)}</div>
      <div className="slot" key={around[0].word} ref={prev} style={{ transform: 'translateY(-100%)' }}>{card(around[0], 0)}</div>
    </main>
  );
}

function Card({ word, next, live, onSection, onMine, onNext }) {
  const entry = useStore().words[word.word];
  const { bg, ink } = colours(word);
  const after = colours(next);
  const used = usedToday(entry);
  const { profile } = getStore();
  const today = live && word.word === todayWord(word.section).word;
  const why = today ? (profile?.name ? `Today’s word for ${profile.name}` : 'Today’s word') : reason(word);
  return (
    <article className="card" inert={!live} style={{ '--bg': bg, '--ink': ink, '--next-bg': after.bg, '--next-ink': after.ink }}>
      <header>
        <nav aria-label="Kinds of word">
          <button aria-pressed={word.section === 'everyday'} onClick={() => onSection('everyday')}>Everyday</button>
          <button aria-pressed={word.section === 'strange'} onClick={() => onSection('strange')}>Strange</button>
        </nav>
        <button className="text" onClick={onMine}>My words</button>
      </header>
      <div className="word" aria-live={live ? 'polite' : 'off'}>
        {why && <p className="today">{why}</p>}
        {word.instead_of && <p className="old"><s>{word.instead_of}</s></p>}
        <WordArt word={word.word} effect={word.effect} />
        <div className="tools">
          <button className="say" onClick={() => speak(word.word)} aria-label={`Hear ${word.word}`}><i><Icon d={SPEAKER} /></i>{word.say}</button>
          <button className="know" onClick={() => { learn(word, 'known'); onNext(); }}>I know this</button>
        </div>
        <p className="meaning">{word.meaning}</p>
        <p className="example">“{word.example}”</p>
        {word.origin && <p className="origin">{word.origin}</p>}
      </div>
      <div className="actions">
        <button className={used ? '' : 'solid'} aria-pressed={used} onClick={() => { if (!used) learn(word, 'liked'); toggleUsed(word.word); }}>{used ? 'Used today' : 'I used it today'}</button>
        <button aria-pressed={!!entry} onClick={() => { if (!entry) learn(word, 'liked'); toggleSaved(word.word); }}>{entry ? 'Saved' : 'Save'}</button>
      </div>
      <button className="next" onClick={onNext}><Icon d={['m6 15 6-6 6 6']} />Swipe up for another word</button>
    </article>
  );
}

function Setup({ onDone }) {
  const { daily, welcomed } = useStore();
  const [minute, setMinute] = useState(daily?.minute ?? 540);
  const [section, setKind] = useState(daily?.section ?? 'everyday');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { time, half } = clock(minute);
  const step = (d) => setMinute((m) => (m + d + 1440) % 1440);
  const run = async (job) => {
    setBusy(true); setProblem('');
    try { await job(); onDone(section); } catch (e) { setProblem(e.message); setBusy(false); }
  };
  const later = () => { setStore({ welcomed: true }); onDone(); };
  const kinds = [['everyday', 'Everyday', 'Better words for things you already say', '#C8D8E7', '#173A5E'], ['strange', 'Strange', 'Wild words you’ve never heard of', '#2B3FF2', '#FFE94A']];
  return (
    <main className="page setup">
      <h1>When should your word arrive?</h1>
      <div className="clock">
        <button onClick={() => step(-30)} aria-label="Earlier"><Icon d={['M5 12h14']} size={24} /></button>
        <p aria-live="polite">{time}<small>{half}</small></p>
        <button onClick={() => step(30)} aria-label="Later"><Icon d={['M5 12h14', 'M12 5v14']} size={24} /></button>
      </div>
      <h2>Which word should we send?</h2>
      <div className="kinds">
        {kinds.map(([id, name, about, bg, ink]) => (
          <button key={id} aria-pressed={section === id} onClick={() => setKind(id)} style={{ '--bg': bg, '--ink': ink }}><b>{name}</b>{about}</button>
        ))}
      </div>
      <p>You can read both kinds in the app any time.</p>
      <div className="end">
        {problem && <p role="alert" className="problem">{problem}</p>}
        {needsHomeScreen ? (
          <div className="steps">
            <b>On iPhone, add Utter to your Home Screen first</b>
            <ol><li>Tap Share in Safari</li><li>Tap Add to Home Screen</li><li>Open Utter from its new icon</li></ol>
          </div>
        ) : (
          <button className="main" disabled={busy} onClick={() => run(() => turnOn({ minute, section }))}>{busy ? 'One moment…' : daily ? 'Save my daily word' : 'Send me a daily word'}</button>
        )}
        {daily && <button className="quiet" disabled={busy} onClick={() => run(turnOff)}>Stop daily words</button>}
        <button className="quiet" onClick={later}>{welcomed ? 'Back to words' : 'Just let me read'}</button>
        {ANDROID && !installed && <a className="quiet" href={APK}>Download the Android app</a>}
      </div>
    </main>
  );
}

function MyWords({ onBack, onOpen, onDaily, onYou }) {
  const { words: mine, daily, profile, seen } = useStore();
  const met = seen.everyday.length + seen.strange.length;
  const all = Object.entries(mine).map(([name, e]) => ({ e, w: findWord(name) })).filter((x) => x.w);
  const known = all.filter((x) => x.e.uses >= GOAL).sort((a, b) => b.e.uses - a.e.uses);
  const due = all.filter((x) => x.e.uses < GOAL && isDue(x.e));
  const later = all.filter((x) => x.e.uses < GOAL && !isDue(x.e));
  const times = (k) => (k === 0 ? 'Not used yet' : `Used ${k} ${k === 1 ? 'time' : 'times'}`);
  const rows = (list) => (
    <ul>{list.map(({ w, e }) => <li key={w.word}><button onClick={() => onOpen(w.word)}><b>{w.word}</b><span>{times(e.uses)}</span></button></li>)}</ul>
  );
  return (
    <main className="page mine">
      <button className="back" onClick={onBack}><Icon d={['m15 6-6 6 6 6']} />Words</button>
      <h1>{profile?.name ? `${profile.name}’s words` : 'My words'}</h1>
      <button className="daily" onClick={onYou}><span>Level and interests</span><b>{levelName(profile?.level ?? 2)}</b></button>
      <button className="daily" onClick={onDaily}><span>Daily word</span><b>{daily ? `${clock(daily.minute).time} ${clock(daily.minute).half}` : 'Off'}</b></button>
      <p className="met">You’ve met {met} {met === 1 ? 'word' : 'words'} so far.</p>
      {!all.length && <p className="empty">Save a word, or tap “I used it today”, and it will show up here.</p>}
      {!!due.length && <h2>Try using these today</h2>}
      {due.map(({ w, e }) => {
        const { bg, ink } = colours(w);
        return (
          <div className="due" key={w.word} style={{ '--bg': bg, '--ink': ink }}>
            <button className="open" onClick={() => onOpen(w.word)}><b>{w.word}</b>{w.instead_of ? `Instead of “${w.instead_of}”` : w.meaning}</button>
            <button className={usedToday(e) ? 'did' : 'did solid'} aria-pressed={usedToday(e)} onClick={() => toggleUsed(w.word)}>{usedToday(e) ? 'Used today' : 'I used it'}</button>
          </div>
        );
      })}
      {!!later.length && <><h2>Coming back in a few days</h2>{rows(later)}</>}
      {!!known.length && <><h2>Already in your vocabulary</h2>{rows(known)}</>}
      {!!all.length && <p className="note">Saved words come back every few days until you’ve used them three times.</p>}
    </main>
  );
}
