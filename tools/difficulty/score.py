"""Difficulty score (0-100) for one question = word + format.

  rarity  0-40  log-scaled rank of the exact spelling+reading: JPDB v2.2 (counted twice: it tells
                kanji spellings from kana ones), BCCWJ, Aozora jukugo; geometric mean of what exists.
  trap    0-20  hand tag 0-3: the reading departs from the one the kanji suggest (相殺 さい, not さつ).
  noway   0-20  hand tag 0-3: no route to the reading from parts or familiar words (熨す 3, 夭逝 1).
  format  0-20  how much the format hides or demands (tiles < typed < half-erased typed ...).

Usage: python3 -I score.py FREQ_PICKLE < rows.tsv   (rows: word reading trap noway format)
The pickle holds (jpdb, bccwj, aozora) dicts, built from the yomitan frequency dictionaries.
"""
import math, pickle, sys

FORMAT = {
    'tiles': 0, 'match': 2, 'kaki': 3, 'fill': 3, 'yoji1': 6, 'yoji2': 10, 'yoji4': 9,
    'typed': 8, 'sentence-typed': 6, 'explode-typed': 12, 'slice-typed': 14, 'slice-tiles': 7,
}

def rarity(jp, bc, az, word, reading):
    ranks = [r for r in (jp.get((word, reading)), jp.get((word, reading)), bc.get((word, reading)), az.get(word)) if r]
    if not ranks:
        return 40.0, None
    g = math.exp(sum(math.log(r) for r in ranks) / len(ranks))
    return max(0.0, min(1.0, (math.log10(g) - 3.0) / 2.3)) * 40, round(g)

def main():
    jp, bc, az = pickle.load(open(sys.argv[1], 'rb'))
    for line in sys.stdin:
        if not line.strip() or line.startswith('#'):
            continue
        q, word, reading, trap, noway, fmt = line.split()[:6]
        r, g = rarity(jp, bc, az, word, reading)
        d = r + int(trap) * 20 / 3 + int(noway) * 20 / 3 + FORMAT[fmt]
        print(f"{q}\t{word}\t{reading}\trank~{g}\trarity {r:4.1f}\ttrap {trap}\tnoway {noway}\t{fmt}\tD={d:5.1f}")

if __name__ == '__main__':
    main()
