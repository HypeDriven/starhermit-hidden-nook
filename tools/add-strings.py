#!/usr/bin/env python3
"""Add translated UI strings: python3 tools/add-strings.py new.json
new.json: {"English key": {"de-DE":..,"es-419":..,"fr-FR":..,"pt-BR":..,"it-IT":..,"<any other locale>":..}}
Regional locales inherit their language's table (en-*, es-*, fr-*, de-*, pt-*, it-*); locales
with no translation given keep the English text. Rewrites assets/strings.json and the
per-locale split assets/l10n/strings/*.json."""
import json, sys
from pathlib import Path
root = Path(__file__).resolve().parents[1]
S = json.loads((root / 'assets/strings.json').read_text())
base = {'en': 'en-US', 'es': 'es-419', 'fr': 'fr-FR', 'de': 'de-DE', 'pt': 'pt-BR', 'it': 'it-IT'}
new = json.loads(Path(sys.argv[1]).read_text())
for key, tr in new.items():
    for loc in S:
        lang = loc.split('-')[0]
        text = tr.get(loc) or (tr.get(base[lang]) if lang in base else None) or key
        S[loc][key] = text
dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':')) + '\n'
(root / 'assets/strings.json').write_text(dump(S))
for loc, t in S.items(): (root / f'assets/l10n/strings/{loc}.json').write_text(dump(t))
print('added', len(new), 'keys to', len(S), 'locales')
