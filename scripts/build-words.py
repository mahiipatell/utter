"""Turns words.txt into the app's word list and the database seed."""
import json, pathlib
root = pathlib.Path(__file__).parent.parent
section, out, count = None, [], {}
for line in (root / 'scripts/words.txt').read_text(encoding='utf-8').splitlines():
    if line.startswith('# '):
        section = 'everyday' if 'EVERYDAY' in line else 'strange'
        continue
    if not line.strip():
        continue
    w, a, say, meaning, eg, effect = line.split('|')
    n = count.get(section, 0); count[section] = n + 1
    out.append(dict(word=w, section=section, position=n, instead_of=a if section == 'everyday' else None,
                    origin=a if section == 'strange' else None, say=say, meaning=meaning, example=eg, effect=effect))
assert len({x['word'] for x in out}) == len(out), 'duplicate word'
(root / 'web/src/words.json').write_text('[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in out) + '\n]\n', encoding='utf-8')
q = lambda v: 'null' if v is None else str(v) if isinstance(v, int) else "'" + v.replace("'", "''") + "'"
cols = ['word', 'section', 'position', 'instead_of', 'origin', 'say', 'meaning', 'example', 'effect']
sql = f"insert into public.words ({', '.join(cols)}) values\n" + ',\n'.join('(' + ', '.join(q(x[c]) for c in cols) + ')' for x in out)
sql += '\non conflict (word) do update set ' + ', '.join(f'{c} = excluded.{c}' for c in cols[1:]) + ';\n'
(root / 'supabase/seed.sql').write_text(sql, encoding='utf-8')
print(count)
