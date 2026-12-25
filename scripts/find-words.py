"""Keeps the word list growing. Runs on GitHub every few hours, see more-words.yml.

1. Takes unused words from a list of real English words, sorted by how common they are.
2. Looks each one up in Wiktionary, and drops names, plurals, rude words and so on.
3. An open-source AI model picks the good ones and explains them in simple English.
4. Checks the result, records the word and adds it to the list.
"""
import html, json, os, pathlib, random, re, sys, time, urllib.error, urllib.parse, urllib.request
from wordfreq import iter_wordlist, zipf_frequency
from levels import level

root = pathlib.Path(__file__).parent.parent
FILE = root / 'web/src/words.json'
SKIPPED = root / 'scripts/skipped.txt'
MODEL = os.environ.get('MODEL', 'gemma4:e4b')
EACH = int(os.environ.get('EACH', '20'))          # new words per section in one run
MINUTES = int(os.environ.get('MINUTES', '45'))    # time limit per section
AHEAD = 1000                                      # always stay this many words ahead of the keenest reader
SITE = 'https://zigfpyyrdurvfyggcrsn.supabase.co/rest/v1/progress?select=section,needed'
KEY = 'sb_publishable_eCZtETTDNSkjM92pMZ4HNw_wmK5c4kl'
RANGE = {'everyday': (3.0, 4.2), 'strange': (0.9, 3.0)}  # how common the words are
EFFECTS = {
    'plain': 'calm or neutral', 'heavy': 'strong, serious or weighty', 'thin': 'delicate, quiet or weak', 'drain': 'running out of energy',
    'fade': 'disappearing, soft or old', 'grow': 'getting bigger or louder', 'shrink': 'small or shy', 'bounce': 'happy, lively or funny',
    'shake': 'angry, scared or cold', 'jumble': 'messy or confused', 'wave': 'flowing, musical or smooth', 'drip': 'wet or falling slowly',
    'fall': 'falling or throwing', 'rise': 'hopeful, warm or going up', 'slump': 'lazy, sad or tired', 'lean': 'fast or slanted',
    'spread': 'long, slow or wide', 'squeeze': 'tight or crowded', 'scatter': 'many small pieces',
}
TOPICS = {'feelings': 'emotions and moods', 'people': 'what people are like and how they treat each other', 'work': 'jobs, study and getting things done', 'daily': 'home, travel, money and routine',
          'nature': 'weather, land, animals and plants', 'food': 'eating, cooking and taste', 'arts': 'music, films, books and beauty', 'fun': 'silly, playful words'}
RUDE = re.compile(r'vulgar|offensive|derogatory|slur|ethnic|sexual|\bsex\b|penis|vagina|genital|buttock|intercourse|prostitut|racis|rape|suicid|drug|narcotic|nazi|excrement|feces|faeces|semen|masturbat|erotic|porn|incest|genocid|nudity|naked', re.I)
FORM = re.compile(r'^(plural|singular|past|present|simple past|comparative|superlative|alternative|obsolete|archaic|dated|misspelling|eye dialect|initialism|acronym|abbreviation|contraction|clipping|synonym|nonstandard|rare form|third-person|gerund|inflection|pronunciation spelling|informal form|\S+ (form|spelling) of)\b|\b(participle|spelling|form) of\b', re.I)


def get(url, headers={}):
    req = urllib.request.Request(url, headers={'User-Agent': 'UtterWords/1.0 (https://github.com/mahiipatell/utter)', **headers})
    for wait in (2, 8, 0):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return r.read().decode()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
        except OSError:
            pass
        time.sleep(wait)
    return None


def look_up(word):
    """Returns the word's Wiktionary meanings and history, or None if it is not a suitable word."""
    time.sleep(0.3)
    page = get('https://en.wiktionary.org/api/rest_v1/page/definition/' + urllib.parse.quote(word))
    entries = json.loads(page).get('en', []) if page else []
    clean = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<style.*?</style>|<[^>]+>', '', s, flags=re.S))).strip()
    meanings = [(e['partOfSpeech'], clean(d['definition'])) for e in entries for d in e['definitions']]
    meanings = [(p, d) for p, d in meanings if d]
    if not meanings or any(RUDE.search(d) for _, d in meanings) or FORM.search(meanings[0][1]) or meanings[0][0] in ('Proper noun', 'Symbol', 'Letter', 'Interjection'):
        return None
    raw = get('https://en.wiktionary.org/w/index.php?action=raw&title=' + urllib.parse.quote(word)) or ''
    english = raw.split('==English==')[-1].split('\n----')[0]
    history = re.search(r'===Etymology[^=]*===\n(.*?)(?=\n==)', english, re.S)
    if RUDE.search(english[:6000]):
        return None
    return {'meanings': [f'({p}) {d}' for p, d in meanings[:5]], 'kinds': {p for p, _ in meanings[:2]}, 'history': history[1].strip()[:500] if history else ''}


def ask(prompt, schema):
    """Asks the model on this machine and returns its JSON answer."""
    body = {'model': MODEL, 'stream': False, 'think': False, 'format': schema, 'options': {'temperature': 0.3, 'num_ctx': 6144, 'num_predict': 500}, 'messages': [{'role': 'user', 'content': prompt}]}
    req = urllib.request.Request('http://localhost:11434/api/chat', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            answer = json.loads(json.load(r)['message']['content'])
        return answer if isinstance(answer, dict) else {}
    except (ValueError, KeyError) as e:
        print('no answer:', repr(e)[:200], flush=True)
        return {}


def fun_words():
    """Wiktionary keeps lists of words by kind. These are the kinds that make people smile."""
    found = set()
    for kind in ('English humorous terms', 'English onomatopoeias', 'English reduplications', 'English apophonic reduplications', 'English rhyming reduplications', 'English literary terms',
                 'English terms with unknown etymologies', 'English terms with uncertain etymologies', 'English whimsical terms', 'English informal terms', 'English blends', 'English poetic terms'):
        more = ''
        for _ in range(20):
            page = json.loads(get('https://en.wiktionary.org/w/api.php?action=query&format=json&list=categorymembers&cmnamespace=0&cmlimit=500&cmtitle='
                                  + urllib.parse.quote('Category:' + kind) + more) or '{}')
            found |= {m['title'] for m in page.get('query', {}).get('categorymembers', [])}
            if 'continue' not in page:
                break
            more = '&cmcontinue=' + urllib.parse.quote(page['continue']['cmcontinue'])
    return found


def obj(**fields):
    return {'type': 'object', 'properties': fields, 'required': list(fields)}


TEXT, YES = {'type': 'string'}, {'type': 'boolean'}
WANT = {
    'everyday': 'adjectives, verbs or adverbs that a university student in India could really say or write this week, and that are a clear step up from a basic phrase such as "very tired", "walk slowly" or "make better". Skip technical, business, medical, legal or political words, and skip words a 12-year-old already uses.',
    'strange': 'words that are surprising, funny, beautiful or oddly specific, and that someone would enjoy telling a friend about. Skip chemicals, medicines, species, foreign words, places, sports terms and dull technical words.',
}


def shortlist(section, words, topic):
    lines = '\n'.join(f'- {w}: {i["meanings"][0]}' for w, i in words.items())
    picked = ask(f'We run a vocabulary app. From this list choose only the words that are {WANT[section]} We are short of words about {TOPICS[topic]}, so choose those first. Be very picky. Most lists hold only two or three good ones, and choosing none is fine.\n\n{lines}', obj(chosen={'type': 'array', 'items': TEXT}))
    return [w for w in dict.fromkeys(picked.get('chosen', [])) if w in words]


def card(section, word, info):
    meanings = '\n'.join(info['meanings'])
    base = f'You write cards for a vocabulary app. Use simple words that a beginner in English knows. British spelling.\n\nWord: {word}\nDictionary meanings:\n{meanings}\n'
    rules = (f'\nWrite JSON with:\n- meaning: the most common meaning, at most 10 simple words, no full stop, without using "{word}" itself\n'
             f'- example: one natural sentence of 6 to 14 words that someone might say to a friend, using exactly "{word}"\n'
             f'- effect: how the word should look: ' + '; '.join(f'{k} = {v}' for k, v in EFFECTS.items()) + '\n'
             + '- topics: the one or two that fit best: ' + '; '.join(f'{k} = {v}' for k, v in TOPICS.items()) + '\n')
    fields = dict(meaning=TEXT, example=TEXT, effect={'type': 'string', 'enum': list(EFFECTS)}, topics={'type': 'array', 'items': {'type': 'string', 'enum': list(TOPICS)}, 'minItems': 1, 'maxItems': 2})
    if section == 'everyday':
        sample = ('- instead_of: the basic phrase of 1 to 4 very common words that people say when they do not know this word. It must mean the same, be the same kind of word and fit in the same place in a sentence. '
                  'Examples: drained = "very tired", stroll = "walk slowly", improve = "make better", rarely = "not often"\n')
        c = ask(base + rules + sample, obj(instead_of=TEXT, **fields))
    else:
        c = ask(base + f'Word history from the dictionary: {info["history"] or "none"}\n' + rules
                + '- origin: one short sentence of at most 14 words on where the word comes from, using only the history above, in plain English with no codes or brackets. Write "" if the history is missing or unclear\n', obj(origin=TEXT, **fields))
    return {k: v if k == 'topics' else re.sub(r'\s+', ' ', str(v)).strip().strip('"“”') for k, v in c.items()}


def simple(text, level, skip=''):
    return all(zipf_frequency(w, 'en') >= level or w == skip for w in re.findall(r"[a-z]+", text.lower().replace('’', "'").replace("'", ' ')))


def problem(section, word, c, phrases):
    """The checks a program can do. Returns what is wrong, or None."""
    if not all(c.get(k) for k in ('meaning', 'example', 'effect')) or c['effect'] not in EFFECTS:
        return 'incomplete'
    if RUDE.search(' '.join(v for v in c.values() if isinstance(v, str))):
        return 'rude'
    if not 5 <= len(c['meaning']) <= 85 or word[:max(4, len(word) - 3)] in c['meaning'].lower():
        return 'meaning'
    if not simple(c['meaning'], 3.4 if section == 'everyday' else 3.0):
        return 'meaning is not simple'
    if word not in re.findall(r'[a-z]+', c['example'].lower()) or not 15 <= len(c['example']) <= 100:
        return 'example'
    if not simple(c['example'], 3.0, word):
        return 'example is not simple'
    if section == 'everyday':
        phrase = c.get('instead_of', '').lower().rstrip('.')
        if not 1 <= len(phrase.split()) <= 4 or len(phrase) > 28 or word in phrase or not simple(phrase, 4.3):
            return 'instead of'
        if phrases.count(phrase) >= 3:
            return 'used that phrase often enough'
    return None


def agrees(section, word, info, c):
    """A second look: the model marks the card like a strict teacher."""
    if section == 'everyday':  # read the swapped sentence alone first, without knowing where it came from
        swapped = re.sub(word, c['instead_of'], c['example'], flags=re.I)
        blind = ask(f'Would a native English speaker say this sentence exactly as it is? Check the grammar strictly.\n\n"{swapped}"\n\nAnswer correct_grammar and sounds_natural, true or false.', obj(correct_grammar=YES, sounds_natural=YES))
        if not blind or not all(blind.values()):
            return False
    claim = f'Word: {word}\nDictionary: {info["meanings"][0]}\nOur meaning: {c["meaning"]}\nOur example: {c["example"]}\n'
    if section == 'everyday':
        claim += f'We say it can replace: "{c["instead_of"]}"\nThe same example with the basic phrase: {re.sub(word, c["instead_of"], c["example"], flags=re.I)}\n'
    a = ask('You are a strict English teacher checking a card before students see it.\n' + claim
            + 'Answer true or false. meaning_correct: our meaning matches the dictionary. example_natural: the example is natural, correct English and uses the word with that meaning.'
            + (' swap_works: a native speaker really says the basic phrase, it means nearly the same, and the example is still correct English and natural with it.' if section == 'everyday' else ''),
            obj(meaning_correct=YES, example_natural=YES, **({'swap_works': YES} if section == 'everyday' else {})))
    return bool(a) and all(a.values())


def main():
    words = json.loads(FILE.read_text(encoding='utf-8'))
    used = {w['word'] for w in words} | set(SKIPPED.read_text().split() if SKIPPED.exists() else [])
    needed = {p['section']: p['needed'] for p in json.loads(get(SITE, {'apikey': KEY}) or '[]')}
    skipped, added = [], []
    for section, (low, high) in RANGE.items():
        have = sum(w['section'] == section for w in words)
        want = min(EACH, needed.get(section, 0) + AHEAD - have)
        print(f'{section}: have {have}, someone needs {needed.get(section)}, adding {max(0, want)}', flush=True)
        if want <= 0:
            continue
        pool = [w for w in iter_wordlist('en') if low <= zipf_frequency(w, 'en') <= high and re.fullmatch('[a-z]{4,16}', w) and w not in used]
        if section == 'strange':
            fun = fun_words()
            pool = [w for w in pool if w in fun]
        print(len(pool), 'words left to look at', flush=True)
        random.shuffle(pool)
        end, new = time.time() + MINUTES * 60, 0
        while new < want and time.time() < end and pool:
            batch = {}
            while len(batch) < 24 and pool:
                w = pool.pop()
                info = look_up(w)
                if info and (section == 'strange' or info['kinds'] & {'Adjective', 'Verb', 'Adverb'}):
                    batch[w] = info
                else:
                    skipped.append(w)
            # Ask for the topic with the fewest words, so every interest has enough.
            count = {t: sum(t in w.get('topics', []) for w in words if w['section'] == section) for t in TOPICS}
            picked = shortlist(section, batch, min(random.sample(list(count), 3), key=count.get))
            skipped += [w for w in batch if w not in picked]
            for w in picked:
                if new >= want or time.time() > end:
                    break
                c = card(section, w, batch[w])
                wrong = problem(section, w, c, [x['instead_of'] for x in words]) or (None if agrees(section, w, batch[w], c) else 'teacher said no')
                print('-' if wrong else '+', w, '|', wrong or '', '|', json.dumps(c, ensure_ascii=False), flush=True)
                if wrong:
                    skipped.append(w)
                    continue
                origin = c.get('origin') or None
                if origin and (len(origin) > 110 or re.search(r'[{}|\[\]<>*]', origin)):
                    origin = None
                end_stop = lambda s: s if s[-1] in '.!?' else s + '.'
                words.append(dict(word=w, section=section, position=have + new, instead_of=c['instead_of'].lower().rstrip('.') if section == 'everyday' else None,
                                  origin=end_stop(origin[0].upper() + origin[1:]) if origin else None, say='', meaning=c['meaning'][0].upper() + c['meaning'][1:].rstrip('.'),
                                  example=end_stop(c['example'][0].upper() + c['example'][1:]).replace("'", '’'), effect=c['effect'],
                                  level=level(w, section), topics=[t for t in dict.fromkeys(c.get('topics') or []) if t in TOPICS][:2]))
                added.append(w)
                new += 1
    print('added', len(added), 'skipped', len(skipped))
    if '--dry' in sys.argv:
        return
    FILE.write_text('[\n' + ',\n'.join(json.dumps(w, ensure_ascii=False) for w in words) + '\n]\n', encoding='utf-8')
    with SKIPPED.open('a') as f:
        f.write(''.join(w + '\n' for w in skipped))


if __name__ == '__main__':
    main()
