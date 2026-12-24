import { useLayoutEffect, useRef } from 'react';
import { scale } from './lib/scale';

// Draws each word so it looks like what it means. Distances are in em, so they scale with the word.
const pick = (list, i) => list[i % list.length];
const EFFECTS = {
  plain: () => ({ w: 700 }),
  heavy: () => ({ w: 800 }),
  thin: () => ({ w: 200 }),
  drain: (i, n) => ({ w: 800 - (600 * i) / (n - 1) }),
  fade: (i, n) => ({ w: 600 - (400 * i) / (n - 1), y: Math.sin(i) * 0.05 }),
  grow: (i, n) => ({ w: 200 + (600 * i) / (n - 1), sy: 1 + (0.9 * i) / (n - 1) }),
  shrink: (i, n) => ({ w: 700, size: 1 - (0.5 * i) / (n - 1) }),
  bounce: (i) => ({ w: 700, y: i % 2 ? -0.16 : 0.04 }),
  shake: (i) => ({ w: 800, r: pick([-7, 6, -5, 9, -8, 5, -9], i) }),
  jumble: (i) => ({ w: 600, y: pick([0, -0.15, 0.1, -0.17, 0.15, -0.2, 0.17, -0.1, 0.07], i), r: pick([-8, 8, -5, 5, -10, 3, 3, 8, 14], i) }),
  wave: (i) => ({ w: 700, y: Math.sin(i * 1.1) * 0.2 }),
  drip: (i) => ({ w: 500, y: pick([0, 0.3, 0.08, 0.47, 0.17, 0.39, 0.03, 0.53, 0.22], i) }),
  fall: (i, n) => { const k = Math.max(0, i - Math.floor(n / 3)); return { w: 700, y: k * k * 0.041, r: k * 14 }; },
  rise: (i, n) => ({ w: 600, y: 0.25 - (0.55 * i) / (n - 1) }),
  slump: (i, n) => ({ w: 600, y: 0.5 * (i / (n - 1)) ** 2, r: 14 * (i / (n - 1)) ** 2 }),
  lean: () => ({ w: 700, skew: -16 }),
  spread: (i, n) => ({ w: 500, gap: 0.01 + (0.14 * i) / (n - 1) }),
  squeeze: () => ({ w: 700, gap: -0.05 }),
  scatter: (i) => ({ w: 500, y: pick([-0.25, 0.18, -0.05, 0.3, -0.3, 0.08, 0.24, -0.16], i), r: pick([-14, 9, 20, -9, 12, -18, 7, 15], i) }),
  flip: (i) => ({ w: 700, r: -3.5 * i }),
};
// Room under words whose letters drop below the line.
const BELOW = { fall: 2.1, drip: 0.5, slump: 0.45, scatter: 0.25, wave: 0.15, jumble: 0.15, rise: 0.2, grow: 0.15 };
const ABOVE = { grow: 0.25, rise: 0.25, bounce: 0.1, wave: 0.15, jumble: 0.15, scatter: 0.25 };

// Turned and slanted letters reach past their own boxes, so those words sit a little smaller.
const TILTED = ['fall', 'flip', 'lean', 'jumble', 'scatter', 'slump'];

export default function WordArt({ word, effect }) {
  const row = useRef(null);
  const letters = [...word];
  const draw = EFFECTS[effect] ?? EFFECTS.plain;

  // Make the word as large as the screen allows.
  useLayoutEffect(() => {
    const fit = () => {
      const el = row.current;
      if (!el) return;
      el.style.fontSize = '100px';
      const room = el.parentElement.clientWidth;
      const max = Math.min(104, (window.innerHeight / scale()) * 0.13);
      el.style.fontSize = `${Math.min(max, (room / el.offsetWidth) * (TILTED.includes(effect) ? 92 : 98))}px`;
    };
    fit();
    document.fonts?.ready.then(fit);
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [word, effect]);

  return (
    <h1 aria-label={word}>
      <span ref={row} className="art" aria-hidden="true" style={{ paddingBottom: `${BELOW[effect] ?? 0}em`, paddingTop: `${ABOVE[effect] ?? 0}em` }}>
        {letters.map((c, i) => {
          const { w, y = 0, r = 0, sy = 1, skew = 0, size = 1, gap = 0 } = draw(i, letters.length);
          return (
            <span key={i} style={{ fontWeight: Math.round(w), fontSize: `${size}em`, marginRight: `${gap}em`, transform: `translateY(${y}em) rotate(${r}deg) skewX(${skew}deg) scaleY(${sy})` }}>{c}</span>
          );
        })}
      </span>
    </h1>
  );
}
