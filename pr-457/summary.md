## Visual check

20 shots (6 scenes) compared: **20 changed** in 6 scene(s), 0 new, 0 removed, 0 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | changed 4 of 4 | desktop: 96411–104081 px, area 1440×900 at 0,0 (100% of the shot), in `div.aerie-x-scroll`<br>phone: 25843–26733 px, area 390×828 at 0,10 (98.1% of the shot), in `div.perm-stack` |
| `admin` | changed 4 of 4 | desktop: 92455–106675 px, area 1440×900 at 0,0 (100% of the shot), in `div.aerie-x-scroll`<br>phone: 20859–22066 px, area 390×828 at 0,10 (98.1% of the shot), in `div.custom-scrollbar` |
| `home` | changed 4 of 4 | desktop: 220344–220483 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar`<br>phone: 20461–22140 px, area 390×828 at 0,10 (98.1% of the shot), in `div.aerie-shell-body` |
| `requests` | changed 2 of 2 | desktop: 206741–224740 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar` |
| `status` | changed 2 of 2 | desktop: 83283–97162 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar` |
| `streams` | changed 4 of 4 | desktop: 432986–487006 px, area 1440×900 at 0,0 (100% of the shot), in `div.custom-scrollbar`<br>phone: 22459–25649 px, area 390×828 at 0,10 (98.1% of the shot), in `div.aerie-shell-body` |

**Text changes**

`admin-permissions` (desktop dark, desktop light):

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
… 11 more changed line(s)
```

`admin-permissions` (phone dark):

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
- button "dashboard Dashboard"
- button "play_circle Streams"
… 11 more changed line(s)
```

`admin-permissions` (phone light):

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
- button "dashboard Dashboard"
- button "play_circle Streams"
… 11 more changed line(s)
```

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
… 11 more changed line(s)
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
- button "dashboard Dashboard"
- button "play_circle Streams"
… 11 more changed line(s)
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
- button "dashboard Dashboard"
- button "play_circle Streams"
… 11 more changed line(s)
```

`home` (desktop dark, desktop light):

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
… 11 more changed line(s)
```

`home` (phone dark):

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
- button "dashboard Dashboard"
- button "play_circle Streams"
… 11 more changed line(s)
```

7 more text change(s) in `summary.json` (`text`).
