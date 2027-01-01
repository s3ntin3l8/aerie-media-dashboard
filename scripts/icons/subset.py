"""Makes the small icon font: only the Material Symbols that Aerie's code names (`npm run icons`).

Every word in quotes in app/, components/, lib/ and the demo's services (scripts/demo/config.mjs) that is an icon in the full font goes into
styles/fonts/icons.woff2, and its name into lib/icons/names.json. `Icon` uses the full font for
every other name (a service's own icon is free text), so a missed name still draws.
"""

import json
import re
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
FULL = ROOT / "styles/fonts/MaterialSymbolsOutlined.woff2"
SMALL = ROOT / "styles/fonts/icons.woff2"
NAMES = ROOT / "lib/icons/names.json"
SOURCES = ("app", "components", "lib")
# The demo runs offline too, where a service shows its own icon instead of a logo.
EXTRA = ("scripts/demo/config.mjs",)
WORD = re.compile(r"""(?<=["'`])[a-z0-9_]+(?=["'`])""")


def ligatures(font):
    """Each icon's name, as it is typed, with the glyph it turns into."""
    typed = {}
    for code, glyph in font.getBestCmap().items():
        typed.setdefault(glyph, chr(code).lower())
    found = {}
    for lookup in font["GSUB"].table.LookupList.Lookup:
        for table in lookup.SubTable:
            table = getattr(table, "ExtSubTable", table)
            for first, entries in getattr(table, "ligatures", {}).items():
                for entry in entries:
                    name = "".join(typed[g] for g in [first, *entry.Component])
                    found[name] = entry.LigGlyph
    return found


def words():
    found = set()
    for folder in SOURCES:
        for path in (ROOT / folder).rglob("*"):
            if path.suffix in (".ts", ".tsx"):
                found.update(WORD.findall(path.read_text(encoding="utf-8")))
    for name in EXTRA:
        found.update(WORD.findall((ROOT / name).read_text(encoding="utf-8")))
    return found


def main():
    # Without this, each run stamps the time and changes the committed file.
    font = TTFont(FULL, recalcTimestamp=False)
    icons = ligatures(font)
    names = sorted(words() & icons.keys())

    glyphs = set(font.getGlyphOrder())
    keep = {icons[name] for name in names}
    # The filled drawing of an icon is a glyph of its own: at FILL 1 the font swaps it in (`rclt`,
    # through FeatureVariations, so no lookup list in the feature itself names it).
    keep |= {f"{glyph}.fill" for glyph in keep} & glyphs

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    # With closure, the letters a to z would pull in every icon again.
    options.layout_closure = False
    subsetter = subset.Subsetter(options)
    subsetter.populate(glyphs=sorted(keep), text="".join(sorted(set("".join(names)))))
    subsetter.subset(font)
    subset.save_font(font, SMALL, options)

    NAMES.write_text(json.dumps(names, indent=2) + "\n", encoding="utf-8")
    print(f"{len(names)} icons, {SMALL.stat().st_size} bytes")


if __name__ == "__main__":
    main()
