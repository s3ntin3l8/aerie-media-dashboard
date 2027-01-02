## Visual check

30 shots (9 scenes) compared: **16 changed** in 5 scene(s), 14 new, 0 removed, 0 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | new 4 of 4 |  |
| `admin` | changed 4 of 4 | desktop: 93330–107901 px, area 1440×900 at 0,0 (100% of the shot), in `div.aerie-x-scroll`<br>phone: 25667–31789 px, area 390×828 at 0,10 (98.1% of the shot), in `div.custom-scrollbar` |
| `apps-sheet` | new 2 of 2 |  |
| `dashboard` | new 4 of 4 |  |
| `discover` | new 4 of 4 |  |
| `embed-sonarr` | changed 4 of 4 | desktop: 24206–1125760 px, area 1440×900 at 0,0 (100% of the shot), in `div.aerie-shell-body` / `main (main#aerie-content)`<br>phone: 12832–30603 px, area 390×601 at 0,16 (71.2% of the shot), in `div.aerie-shell-body` |
| `requests` | changed 2 of 2 | desktop: 188134–211748 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar` |
| `status` | changed 2 of 2 | desktop: 88894–102075 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar` |
| `streams` | changed 4 of 4 | desktop: 413574–483623 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar`<br>phone: 22459–25649 px, area 390×828 at 0,10 (98.1% of the shot), in `div.aerie-shell-body` |

**Text changes**

`admin` (desktop dark, desktop light):

```diff
- complementary:
- navigation "Primary": dashboard play_circle apps bookmark_added 3
+ link "Skip to content":
+ /url: "#aerie-content"
+ banner:
+ link "Aerie":
+ /url: /
+ navigation "Primary":
+ link "Discover":
+ /url: /
+ link "Requests 3 waiting":
+ /url: /requests
… 51 more changed line(s)
```

`admin` (phone dark):

```diff
- alert
+ link "Skip to content":
+ /url: "#aerie-content"
- text: AERIE Media Command Center
+ link "Aerie":
+ /url: /
- button "Toggle theme": light_mode
- button "Open admin panel":
+ button "Apps": apps
+ 'button "Account: Demo Admin (demo@aerie.invalid)"':
+ button "lock Permissions"
- button "star_border"
… 20 more changed line(s)
```

`admin` (phone light):

```diff
- alert
+ link "Skip to content":
+ /url: "#aerie-content"
- text: AERIE Media Command Center
+ link "Aerie":
+ /url: /
- button "Toggle theme": dark_mode
- button "Open admin panel":
+ button "Apps": apps
+ 'button "Account: Demo Admin (demo@aerie.invalid)"':
+ button "lock Permissions"
- button "star_border"
… 20 more changed line(s)
```

`embed-sonarr` (desktop dark):

```diff
- complementary:
- navigation "Primary": dashboard play_circle apps bookmark_added 3
+ link "Skip to content":
+ /url: "#aerie-content"
+ banner:
+ link "Aerie home":
+ /url: /
- text: autorenew history tune
- button "search"
- button "admin_panel_settings"
- button "light_mode"
+ heading "Sonarr" [level=1]
… 42 more changed line(s)
```

`embed-sonarr` (desktop light):

```diff
- complementary:
- navigation "Primary": dashboard play_circle apps bookmark_added 3
+ link "Skip to content":
+ /url: "#aerie-content"
+ banner:
+ link "Aerie home":
+ /url: /
- text: autorenew history tune
- button "search"
- button "admin_panel_settings"
- button "dark_mode"
+ heading "Sonarr" [level=1]
… 42 more changed line(s)
```

`embed-sonarr` (phone dark, phone light):

```diff
- alert
- main:
- button "Back to services": arrow_back
+ link "Skip to content":
+ /url: "#aerie-content"
+ banner:
- text: v4.0.14.2939 · embedded
- button "Pin to favorites": star
- link "Open in new tab":
- /url: http://127.0.0.1:3931/stand-in/sonarr
- text: open_in_new
- text: 99.96% · 64ms lock_open http://127.0.0.1:3931/stand-in/sonarr FRAME-ANCESTORS OK
… 4 more changed line(s)
```

`requests`:

```diff
- complementary:
- navigation "Primary": dashboard play_circle apps bookmark_added 3
+ link "Skip to content":
+ /url: "#aerie-content"
+ banner:
+ link "Aerie":
+ /url: /
+ navigation "Primary":
+ link "Discover":
+ /url: /
+ link "Requests 3 waiting":
+ /url: /requests
… 28 more changed line(s)
```

`status`:

```diff
- complementary:
- navigation "Primary": dashboard play_circle apps bookmark_added 3
+ link "Skip to content":
+ /url: "#aerie-content"
+ banner:
+ link "Aerie":
+ /url: /
+ navigation "Primary":
+ link "Discover":
+ /url: /
+ link "Requests 3 waiting":
+ /url: /requests
… 64 more changed line(s)
```

3 more text change(s) in `summary.json` (`text`).
