"""Records every word with Kokoro, an open-source voice (Apache 2.0). Runs on GitHub, see voice.yml."""
import json, pathlib, subprocess
import numpy as np, soundfile as sf
from kokoro import KPipeline

root = pathlib.Path(__file__).parent.parent
out = root / 'web/public/audio'
out.mkdir(parents=True, exist_ok=True)
fixes = json.loads((root / 'scripts/sounds.json').read_text(encoding='utf-8'))
voice = KPipeline(lang_code='b')
log = []
for w in json.loads((root / 'web/src/words.json').read_text(encoding='utf-8')):
    word = w['word']
    text = f'[{word}](/{fixes[word]}/).' if word in fixes else f'{word}.'
    parts = list(voice(text, voice='bf_emma', speed=0.85))
    sf.write('/tmp/w.wav', np.concatenate([p.audio.numpy() for p in parts]), 24000)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', '/tmp/w.wav', '-af',
                    'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,adelay=60,apad=pad_dur=0.12,loudnorm=I=-16:TP=-1.5',
                    '-ar', '24000', '-b:a', '48k', str(out / f'{word}.mp3')], check=True)
    log.append(f"{word}\t{w['say']}\t{' '.join(p.phonemes for p in parts)}")
(root / 'scripts/sounds-used.tsv').write_text('\n'.join(log) + '\n', encoding='utf-8')
