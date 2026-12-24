# Utter

A word a day. **Everyday** gives you a better word for things you already say ("very tired" → *drained*). **Strange** gives you words you have never heard of (*defenestrate*).

**Web app:** https://utter-words.vercel.app
**Android app:** [Download utter.apk](https://github.com/mahiipatell/utter/releases/latest/download/utter.apk)

![Utter screens](docs/screens.png)

## Features

- A daily notification at the time you choose
- Swipe up for another word, swipe down to go back
- Every word is drawn to look like its meaning: *drained* runs out of weight, *defenestrate* falls off its line
- Pastel colours for everyday words, loud colours for strange ones
- Tap the speaker to hear any word
- Save words and mark when you use them. They come back every few days until you have used them three times
- Works offline once opened

## Tech stack

- **App:** React, Vite, CSS
- **Android:** Capacitor, with notifications scheduled on the phone
- **Backend:** Supabase (PostgreSQL, Edge Functions, a five-minute timer) and Web Push
- **Voice:** recordings made with Kokoro, an open-source voice
- **Hosting and builds:** Vercel and GitHub Actions

## Setup

```bash
cd web
npm install
npm run dev
```

To add words, edit `scripts/words.txt`, run `python scripts/build-words.py`, run `supabase/seed.sql` on the database and push. GitHub records the new words by itself. To release a new APK, change the number in `VERSION` and push.

## Architecture

- **iPhone and web:** the browser gives the app a push address, which the `push` function stores with the chosen time. Every five minutes the database checks whose time it is and wakes `send-daily`, which sends the word.
- **Android app:** the phone schedules the next 60 days itself, so it needs no internet.
- Everyone gets the same word on the same day. The app and the server work it out from the date.
- Saved words stay on your device. There are no accounts.

## API endpoints

| Endpoint | What it does |
|---|---|
| `GET /rest/v1/words` | The word list (read only) |
| `GET /functions/v1/push` | The public key needed to subscribe |
| `POST /functions/v1/push` | Turn the daily word on, change it or turn it off |
| `POST /functions/v1/send-daily` | Sends due words. Only the timer has the key |

## Project structure

```
web/        the app, and web/android for the Android project
supabase/   database tables, timer and server functions
scripts/    the word list and the tools that build and record it
.github/    jobs that record the words and build the APK
```

## Future improvements

- See which friends used today's word
- Practice questions for saved words
