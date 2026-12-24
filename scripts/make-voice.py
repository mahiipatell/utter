"""Records every word with Kokoro, an open-source voice (Apache 2.0). Runs on GitHub, see voice.yml."""
import json, pathlib, subprocess
import numpy as np, soundfile as sf
from kokoro import KPipeline

root = pathlib.Path(__file__).parent.parent
out = root / 'web/public/audio'
out.mkdir(parents=True, exist_ok=True)
fixes = json.loads((root / 'scripts/sounds.json').read_text(encoding='utf-8'))
voice = KPipeline(lang_code='b')
RATE = 24000


def middle(sound):
    """The voice adds a small noise at the start and end, so each word is said three times and the middle one is kept."""
    step = RATE // 100
    loud = [np.sqrt((sound[i:i + step] ** 2).mean()) > 0.006 for i in range(0, len(sound) - step, step)]
    parts, start, quiet = [], None, 0
    for i, on in enumerate(loud + [False] * 20):
        if on:
            start = i if start is None else start
            quiet = 0
        elif start is not None:
            quiet += 1
            if quiet == 14:  # 0.14 seconds of silence ends a word
                parts.append((start, i - 13))
                start = None
    parts = [p for p in parts if p[1] - p[0] > 15]
    if len(parts) != 3:
        return None
    a, b = parts[1]
    return sound[max(0, (a - 3) * step):(b + 4) * step]


log = []
for w in json.loads((root / 'web/src/words.json').read_text(encoding='utf-8')):
    word = w['word']
    once = f'[{word}](/{fixes[word]}/).' if word in fixes else f'{word}.'
    for speed in (0.85, 0.8, 0.9, 0.75, 1.0):
        parts = list(voice(' '.join([once] * 3), voice='bf_emma', speed=speed))
        clip = middle(np.concatenate([p.audio.numpy() for p in parts]))
        if clip is not None:
            break
    else:
        raise SystemExit(f'Could not find the middle of "{word}"')
    sf.write('/tmp/w.wav', clip, RATE)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', '/tmp/w.wav', '-af',
                    'afade=t=in:d=0.01,adelay=60,apad=pad_dur=0.15,loudnorm=I=-16:TP=-1.5',
                    '-ar', '24000', '-b:a', '48k', str(out / f'{word}.mp3')], check=True)
    log.append(f"{word}\t{w['say']}\t{parts[0].phonemes.split('.')[0]}")
(root / 'scripts/sounds-used.tsv').write_text('\n'.join(log) + '\n', encoding='utf-8')
