import { useEffect, useState } from 'react';
import { getStore, setStore } from './lib/store';
import { CHECK, GOALS, levelFrom, levelName, TOPICS } from './lib/you';

const LOOK = [['#C8D8E7', '#173A5E'], ['#F8F2E2', '#4A3A12'], ['#E0D0DC', '#47224A'], ['#DEE7CE', '#27431E'], ['#2B3FF2', '#FFE94A']];

// Four short questions, asked once. You can change the answers later from My words.
export default function You({ paint, onDone, onSkip }) {
  const old = getStore().profile;
  const [step, setStep] = useState(0);
  const [name, setName] = useState(old?.name ?? '');
  const [goals, setGoals] = useState(old?.goals ?? []);
  const [topics, setTopics] = useState(old?.topics ?? []);
  const [known, setKnown] = useState(old?.checked ?? []);
  const [bg, ink] = LOOK[step];
  useEffect(() => { paint(bg, step < 4); scrollTo(0, 0); }, [step]);

  const level = old && String(known) === String(old.checked) ? old.level : levelFrom(known.length);
  const flip = (list, set) => (id) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const next = () => {
    if (step === 3) setStore({ profile: { name: name.trim(), goals, topics, checked: known, level } });
    setStep(step + 1);
  };
  const choices = (list, picked, set, kind = '') => (
    <div className={`choices ${kind}`}>
      {list.map(([id, label]) => <button type="button" key={id} aria-pressed={picked.includes(id)} onClick={() => flip(picked, set)(id)}>{label}</button>)}
    </div>
  );
  const likes = TOPICS.filter(([id]) => topics.includes(id)).map(([, l]) => l.toLowerCase());
  const listed = likes.length > 1 ? `${likes.slice(0, -1).join(', ')} and ${likes.at(-1)}` : likes[0];
  return (
    <main className="you" style={{ '--bg': bg, '--ink': ink }}>
      <form className="page" onSubmit={(e) => { e.preventDefault(); if (step < 4) next(); else onDone(goals.length === 1 && goals[0] === 'fun' ? 'strange' : 'everyday'); }}>
        <header>
          {step > 0 && step < 4 ? <button type="button" onClick={() => setStep(step - 1)}>Back</button> : <span />}
          {step < 4 && <span>{step + 1} of 4</span>}
          {step < 4 ? <button type="button" onClick={onSkip}>{old ? 'Cancel' : 'Skip'}</button> : <span />}
        </header>
        {step === 0 && <><h1><label htmlFor="name">What should we call you?</label></h1>
          <input id="name" value={name} maxLength={20} autoComplete="given-name" placeholder="Your name" onChange={(e) => setName(e.target.value)} />
          <p>Your answers stay on this phone.</p></>}
        {step === 1 && <><h1>What do you want better words for?</h1><p>Choose as many as you like.</p>{choices(GOALS, goals, setGoals)}</>}
        {step === 2 && <><h1>What do you like talking about?</h1><p>Choose as many as you like.</p>{choices(TOPICS, topics, setTopics, 'two')}</>}
        {step === 3 && <><h1>Which of these do you know?</h1><p>Tap a word only if you could explain it to a friend.</p>{choices(CHECK.map((w) => [w, w]), known, setKnown, 'two')}</>}
        {step === 4 && <div className="ready"><h1>{name.trim() ? `Your words are ready, ${name.trim()}` : 'Your words are ready'}</h1>
          <p>Your level: <b>{levelName(level)}</b></p>
          <p>{listed ? `You’ll see more words about ${listed}.` : 'You’ll see a mix of everything.'}</p>
          <p>Tap “I know this” when a word is too easy. Utter will give you harder ones.</p></div>}
        <button className="main">{step < 3 ? 'Next' : step === 3 ? (known.length ? 'Find my level' : 'I don’t know any yet') : 'Show my words'}</button>
      </form>
    </main>
  );
}
