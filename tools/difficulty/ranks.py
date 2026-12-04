"""Word rank table for the difficulty score: content/difficulty/ranks.json, {item id: rank or null}.

The rank is the corpus rank of the exact spelling and reading: JPDB v2.2 (counted twice, since it tells kanji
spellings from kana ones) and BCCWJ, as a geometric mean of what exists. Hub items use the compounds' ranks,
match items the rarest pair. The frequency lists stay outside the repo (they are large); build them with

  git clone --depth 1 --filter=blob:none --no-checkout https://github.com/Kuuuube/yomitan-dictionaries k
  (cd k && git checkout HEAD -- data/jpdb_v2.2_freq_list_2024-10-13.csv dictionaries/BCCWJ_SUW_LUW_combined.zip)
  mkdir bccwj && unzip -q k/dictionaries/BCCWJ_SUW_LUW_combined.zip -d bccwj

Usage: python3 -I tools/difficulty/ranks.py JPDB_CSV BCCWJ_DIR
"""
import csv, glob, json, math, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')

def load(jpdb_csv, bccwj_dir):
    csv.field_size_limit(10**9)
    jp, any_ = {}, {}
    with open(jpdb_csv, encoding='utf-8') as f:
        rows = csv.reader(f, delimiter='\t'); next(rows)
        for row in rows:
            try: fr = int(row[2])
            except (ValueError, IndexError): continue
            k = (row[0], row[1])
            if k not in jp or fr < jp[k]: jp[k] = fr
            if row[0] not in any_ or fr < any_[row[0]]: any_[row[0]] = fr
    bc = {}
    for p in glob.glob(os.path.join(bccwj_dir, 'term_meta_bank_*.json')):
        for t, _, d in json.load(open(p, encoding='utf-8')):
            fr = d.get('frequency'); fr = fr.get('value') if isinstance(fr, dict) else fr
            k = (t, d.get('reading', t))
            if fr and (k not in bc or fr < bc[k]): bc[k] = fr
    return jp, bc, any_

def kata(s): return ''.join(chr(ord(c) + 96) if 'ぁ' <= c <= 'ゖ' else c for c in s)

def gmean(xs): return round(math.exp(sum(map(math.log, xs)) / len(xs))) if xs else None

def item_rank(it, jp, bc, any_):
    def rank(w, r):
        a = jp.get((w, r)); b = bc.get((w, kata(r))) or bc.get((w, r))
        return gmean([x for x in (a, a, b) if x])
    t, p = it['type'], it['prompt']
    full = lambda: it['answer'] + (it.get('okuri') or '')
    if t == 'hub': return gmean([x for x in (any_.get(h.replace('□', it['answer'])) for h in it['hub']) if x])
    if t == 'match': return max(rank(w, r) or 300000 for w, r in it['pairs'])
    if t == 'radical': return None
    if t == 'bunyomi': return rank(p[it['target'][0]:it['target'][1]], full())
    if t in ('yomi', 'slice', 'explode'): return rank(p, full())
    if t == 'kaki': return rank(it['answer'], p) or any_.get(it['answer'])
    if t == 'fill': w = p.replace('□', it['answer']); return rank(w, it.get('reading', '')) or any_.get(w)
    if t == 'yoji': return rank(p, it.get('reading', '')) or any_.get(p)
    return None

def main():
    jp, bc, any_ = load(sys.argv[1], sys.argv[2])
    out = {}
    for f in sorted(glob.glob(os.path.join(ROOT, 'content', 'bank', 'band*.json'))):
        for it in json.load(open(f, encoding='utf-8')): out[it['id']] = item_rank(it, jp, bc, any_)
    with open(os.path.join(ROOT, 'content', 'difficulty', 'ranks.json'), 'w', encoding='utf-8') as f:
        json.dump(dict(sorted(out.items())), f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    print(f'{len(out)} items, {sum(v is None for v in out.values())} without a rank')

if __name__ == '__main__':
    main()
