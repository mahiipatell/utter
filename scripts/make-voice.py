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
    level = np.array([np.sqrt((sound[i:i + step] ** 2).mean()) for i in range(0, len(sound) - step, step)])
    first, last = np.flatnonzero(level > level.max() * 0.1)[[0, -1]]
    span = last - first
    for share in (0.01, 0.02, 0.035, 0.05, 0.08):
        gaps, start = [], None
        for i in range(first, last + 1):
            if level[i] < level.max() * share:
                start = i if start is None else start
            elif start is not None:
                gaps.append((i - start, start, i))
                start = None
        # One pause about a third of the way through and one about two thirds.
        one = max((g for g in gaps if 0.2 < (g[1] - first) / span < 0.45), default=(0,))
        two = max((g for g in gaps if 0.5 < (g[1] - first) / span < 0.8), default=(0,))
        if one[0] >= 8 and two[0] >= 8:
            return sound[max(0, (one[2] - 3) * step):(two[1] + 3) * step]
    print('no clear pauses', len(level), ' '.join(f'{x / level.max():.2f}' for x in level[::4]), flush=True)
    return None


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
