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


def middle(result):
    """The voice makes small noises when it starts and stops, so each word is said three times and the middle one is kept.
    It reports how long every sound lasts (in 1/40 seconds), which tells us where the pauses are."""
    sound, times = result.audio.numpy(), np.cumsum(result.pred_dur.numpy()) / 40 * RATE
    step = RATE // 200

    def pause(stop):
        near = range(int(times[stop]), int(times[stop + 2]), step)
        return min(near, key=lambda i: (sound[i:i + step] ** 2).mean())
    one = result.phonemes.index(';')
    return sound[pause(one):pause(result.phonemes.index(';', one + 1))]


log = []
for w in json.loads((root / 'web/src/words.json').read_text(encoding='utf-8')):
    word = w['word']
    once = f'[{word}](/{fixes[word]}/)' if word in fixes else word
    parts = list(voice(f'{once}; {once}; {once}.', voice='bf_emma', speed=0.85))
    assert len(parts) == 1 and parts[0].phonemes.count(';') == 2, (word, [p.phonemes for p in parts])
    clip = middle(parts[0])
    clip[-240:] *= np.linspace(1, 0, 240)
    sf.write('/tmp/w.wav', clip, RATE)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', '/tmp/w.wav', '-af',
                    'afade=t=in:d=0.01,adelay=60,apad=pad_dur=0.15,loudnorm=I=-16:TP=-1.5',
                    '-ar', '24000', '-b:a', '48k', str(out / f'{word}.mp3')], check=True)
    log.append(f"{word}\t{w['say']}\t{parts[0].phonemes.split(';')[0]}")
(root / 'scripts/sounds-used.tsv').write_text('\n'.join(log) + '\n', encoding='utf-8')
