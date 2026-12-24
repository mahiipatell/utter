"""A second program listens to each recording and writes down what it hears, to catch bad ones."""
import json, pathlib
from faster_whisper import WhisperModel
root = pathlib.Path(__file__).parent.parent
ears = WhisperModel('small.en', device='cpu', compute_type='int8')
for w in json.loads((root / 'web/src/words.json').read_text(encoding='utf-8')):
    heard = ' '.join(s.text for s in ears.transcribe(str(root / f"web/public/audio/{w['word']}.mp3"), beam_size=3)[0]).strip()
    same = ''.join(c for c in heard.lower() if c.isalpha()) == w['word']
    print('HEARD', 'ok   ' if same else 'CHECK', w['word'], '->', heard, flush=True)
