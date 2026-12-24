import { Capacitor } from '@capacitor/core';

// Every word has a recording. It is fetched when the card appears, so a tap plays at once.
const ready = new Map();
let playing;
const path = (word) => `/audio/${encodeURIComponent(word)}.mp3`;

export function prepare(word) {
  if (ready.has(word)) return;
  ready.set(word, null);
  fetch(path(word))
    .then((r) => (r.ok && !r.headers.get('content-type')?.includes('html') ? r.blob() : Promise.reject()))
    .then((b) => ready.set(word, URL.createObjectURL(b)))
    .catch(() => ready.delete(word));
}

export async function speak(word) {
  playing?.pause();
  playing = new Audio(ready.get(word) || path(word));
  try { await playing.play(); } catch (e) { if (e.name !== 'AbortError') await phoneVoice(word); }
}

// If a recording is missing, the phone reads the word itself.
async function phoneVoice(word) {
  if (Capacitor.isNativePlatform()) {
    const { TextToSpeech } = await import('@capacitor-community/text-to-speech');
    return TextToSpeech.speak({ text: word, lang: 'en-GB', rate: 0.9 }).catch(() => {});
  }
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(word);
  u.lang = 'en-GB'; u.rate = 0.9;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
}
