import { Capacitor } from '@capacitor/core';
import bundled from '../words.json';
import { SITE } from './config';

const native = Capacitor.isNativePlatform();

// Every word has a recording. It is fetched when the card appears, so a tap plays at once.
// The Android app carries the recordings it was built with and gets newer ones from the website.
const ready = new Map();
const own = new Set(bundled.map((w) => w.word));
let playing;
const path = (word) => `${native && !own.has(word) ? SITE : ''}/audio/${encodeURIComponent(word)}.mp3`;

export function prepare(word) {
  if (ready.get(word)) return;
  fetch(path(word))
    .then((r) => (r.ok && !r.headers.get('content-type')?.includes('html') ? r.blob() : Promise.reject(r.status)))
    .then((b) => ready.set(word, URL.createObjectURL(b)))
    .catch(() => ready.set(word, false));
}

export async function speak(word) {
  playing?.pause();
  if (ready.get(word) === false) return phoneVoice(word);
  playing = new Audio(ready.get(word) || path(word));
  try { await playing.play(); } catch (e) { if (e.name !== 'AbortError') await phoneVoice(word); }
}

// If a recording is missing, the phone reads the word itself.
async function phoneVoice(word) {
  if (native) {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech');
    return TextToSpeech.speak({ text: word, lang: 'en-GB', rate: 0.9 }).catch(() => {});
  }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(word);
  u.lang = 'en-GB'; u.rate = 0.9;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
