## Visual check

94 shots (24 scenes) compared: **18 changed** in 5 scene(s), 4 new, 0 removed, 72 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `discover` | changed 4 of 4 | desktop: 44108–48522 px, area 1271×300 at 128,600 (29.4% of the shot), in `region "Your requests" (section.disc-section)` / `list (ul.disc-requests) in region "Your requests"`<br>phone: 18627–19527 px, area 353×304 at 18,481 (32.6% of the shot), in `region "Your requests" (section.disc-section)` |
| `report-dialog` | new 4 of 4 |  |
| `requests` | changed 4 of 4 | desktop: 1194–1258 px, area 304×27 at 1079,387 (0.6% of the shot), in `button "Something’s wrong with Salt Meridian" (button.btn)`<br>phone: 33364–34504 px, area 354×383 at 18,402 (41.2% of the shot), in `region "On their way" (section.myreq-group)` |
| `surprise` | changed 2 of 4 | desktop: 15715–37040 px, area 1271×302 at 125,598 (29.6% of the shot), in `region "Your requests" (section.disc-section)` / `list (ul.disc-requests) in region "Your requests"` |
| `title-movie` | changed 4 of 4 | desktop: 1646–2489 px, area 359×47 at 152,130 (1.3% of the shot), in `button "open_in_new Open in Radarr" (button.btn)` / `button "Something’s wrong with Night Tram to Ve…" (button.btn)`<br>phone: 34174–35749 px, area 390×660 at 0,57 (78.2% of the shot), in `div.title-columns` / `div.title-body` |
| `title-series` | changed 4 of 4 | desktop: 1517–4834 px, area 360×48 at 451,440 (1.3% of the shot), in `button "open_in_new Open in Sonarr" (button.btn)` / `button "Something’s wrong with Harbour Lights" (button.btn)`<br>phone: 25260–25807 px, area 390×117 at 0,600 (13.9% of the shot), in `link "play_arrow Watch on Plex" (a.btn)` |

**Text changes**

`discover`:

```diff
+ button "Something’s wrong with Harbour Lights": Something’s wrong
```

`requests`:

```diff
+ button "Something’s wrong with Salt Meridian": Something’s wrong
+ button "Something’s wrong with The Long Thaw": Something’s wrong
+ region "Your reports":
+ heading "Your reports" [level=2]
+ list:
+ listitem:
+ heading "Midnight Ledger" [level=3]:
+ link "Midnight Ledger":
+ /url: /library/series/79206
+ paragraph: Subtitles · Season 1, episode 2
+ paragraph: Answered, still open
+ list:
… 19 more changed line(s)
```

`surprise`:

```diff
+ button "Something’s wrong with Harbour Lights": Something’s wrong
```

`title-movie`:

```diff
+ button "Something’s wrong with Night Tram to Veldt": Something’s wrong
```

`title-series`:

```diff
+ button "Something’s wrong with Harbour Lights": Something’s wrong
```
