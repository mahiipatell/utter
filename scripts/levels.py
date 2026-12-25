"""How hard a word is, from 1 (common) to 5 (rare), compared with the other words in its section."""
from wordfreq import zipf_frequency

STEPS = {'everyday': (4.0, 3.65, 3.3, 3.0), 'strange': (2.5, 2.0, 1.5, 1.1)}


def level(word, section):
    return 1 + sum(zipf_frequency(word, 'en') < step for step in STEPS[section])
