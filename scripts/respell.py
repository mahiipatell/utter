"""Turns the voice's sound symbols into an easy guide: kəfˈʌfᵊl becomes kuh-FUF-ul."""
import re

VOWELS = {'ɑː': 'ah', 'ɔː': 'aw', 'ɜː': 'ur', 'iː': 'ee', 'uː': 'oo', 'ɛː': 'air', 'ɪə': 'eer', 'ʊə': 'oor', 'A': 'ay', 'I': 'y', 'Q': 'oh', 'O': 'oh', 'W': 'ow', 'Y': 'oy',
          'a': 'a', 'ɒ': 'o', 'ɛ': 'e', 'ɪ': 'ih', 'i': 'ee', 'ʊ': 'uu', 'ʌ': 'u', 'ə': 'uh', 'ᵊ': 'u', 'æ': 'a', 'u': 'oo', 'ɔ': 'aw', 'ɑ': 'ah', 'ᵻ': 'ih', 'ɐ': 'uh', 'o': 'oh', 'e': 'e'}
SOUNDS = {'ʃ': 'sh', 'ʒ': 'zh', 'ʧ': 'ch', 'ʤ': 'j', 'θ': 'th', 'ð': 'th', 'ŋ': 'ng', 'ɹ': 'r', 'j': 'y', 'ɡ': 'g', 'ɾ': 't', 'x': 'kh', 'ɬ': 'l'}
SHORT = set('aɒɛɪʌʊæ')
STARTS = {a + b for a in ('p', 'b', 'k', 'g', 'f') for b in 'rl'} | {'tr', 'dr', 'thr', 'shr', 'st', 'sp', 'sk', 'sl', 'sm', 'sn', 'sw', 'tw', 'kw', 'str', 'spr', 'skr', 'spl', 'skw', 'ky', 'py', 'by', 'fy', 'my', 'ny', 'vy', 'hy', 'ty', 'dy', 'sy', 'ly'}


def respell(sounds):
    sounds = re.sub('(?<![ˈˌ])ɪə', 'iə', re.sub('(?<![ˈˌ])ʊə', 'uə', sounds))
    parts = re.findall('ˈ|ˌ|' + '|'.join(sorted(map(re.escape, VOWELS), key=len, reverse=True)) + '|' + '|'.join(SOUNDS) + '|[a-z]', sounds)
    beats, between, stress = [], [[]], ''
    for p in parts:
        if p in 'ˈˌ':
            stress = p
        elif p in VOWELS:
            beats.append((p, stress)); between.append([]); stress = ''
        else:
            between[-1].append(SOUNDS.get(p, p))
    if not beats:
        return sounds
    front, back = [''.join(between[0])], []
    for i in range(1, len(beats)):
        mid, (vowel, loud) = between[i], beats[i - 1]
        cut = 0
        if len(mid) > 1:
            cut = next(k for k in range(len(mid)) if k == len(mid) - 1 or ''.join(mid[k:]) in STARTS)
        if len(mid) == 1 and vowel in SHORT and (loud or mid[0] == 'ng'):
            cut = 1
        if len(mid) > 1 and cut == 0 and vowel in SHORT and loud:
            cut = 1
        back.append(''.join(mid[:cut])); front.append(''.join(mid[cut:]))
    back.append(''.join(between[-1]))
    out = []
    for f, (vowel, loud), b in zip(front, beats, back):
        v = VOWELS[vowel]
        if b and v in ('uh', 'ih'):
            v = v[0]
        if v == 'y' and not f:
            v = 'eye'
        if out and out[-1].lower().endswith('r') and f.startswith('r'):
            f = f[1:]  # hih-LAIR-ee-us, not hih-LAIR-ree-us
        one = f + v + b
        out.append(one.upper() if loud == 'ˈ' else one)
    return '-'.join(out) if len(out) > 1 else out[0].lower()
