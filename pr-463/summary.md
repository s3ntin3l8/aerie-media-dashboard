## Visual check

30 shots (9 scenes) compared: **4 changed** in 1 scene(s), 2 new, 0 removed, 24 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `apps-sheet` | new 2 of 2 |  |
| `embed-sonarr` | changed 4 of 4 | desktop: 9900–1115613 px, area 1394×873 at 46,27 (93.9% of the shot), in `main (main#aerie-content)`<br>phone: 6726–303160 px, area 390×827 at 0,17 (98% of the shot), in `div.aerie-shell-body` |

**Text changes**

`embed-sonarr` (desktop dark, desktop light):

```diff
- text: sync Loading embedded session…
```

`embed-sonarr` (phone dark, phone light):

```diff
- main:
- button "Back to Services": arrow_back
+ banner:
- link "Open Sonarr in a new tab":
- /url: http://127.0.0.1:3931/stand-in/sonarr
- text: open_in_new
- button "Unpin Sonarr": push_pin
- text: sync Loading embedded session…
+ button "Apps": apps
+ main:
```
