## Visual check

50 shots (13 scenes) compared: **42 changed** in 11 scene(s), 4 new, 0 removed, 4 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | changed 4 of 4 | desktop: 2712–2872 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2374–2498 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `admin` | changed 4 of 4 | desktop: 2712–2872 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2374–2498 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `dashboard` | changed 4 of 4 | desktop: 2734–2884 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2374–2498 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `discover` | changed 4 of 4 | desktop: 5953–6176 px, area 855×40 at 512,14 (2.6% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2568–2690 px, area 328×815 at 30,21 (81.2% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `embed-sonarr` | changed 4 of 4 | desktop: 2734–2884 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 414–445 px, area 89×14 at 176,21 (0.4% of the shot), in `link "warning 3 problems Status: 3 problems" (a.aerie-status-chip)` |
| `members` | changed 4 of 4 | desktop: 2712–2872 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2374–2498 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `request-dialog` | changed 2 of 4 | desktop: 4721–6181 px, area 861×44 at 509,12 (2.9% of the shot), in `navigation "Primary" (nav.aerie-top-nav)` |
| `requests` | changed 4 of 4 | desktop: 5853–6053 px, area 837×40 at 530,14 (2.6% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2596–2675 px, area 327×815 at 31,21 (81% of the shot), in `listitem "The Long Thaw Season 1 check 6 of 10 ep…" (li.myreq-row)` |
| `search` | changed 4 of 4 | desktop: 5953–6176 px, area 855×40 at 512,14 (2.6% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2568–2690 px, area 328×815 at 30,21 (81.2% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `simple-status` | changed 4 of 4 | desktop: 5237–5462 px, area 837×40 at 530,14 (2.6% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2455–2586 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `streams` | changed 4 of 4 | desktop: 5289–5547 px, area 837×40 at 530,14 (2.6% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2470–2607 px, area 327×815 at 31,21 (81% of the shot), in `div.card` |
| `system` | new 4 of 4 |  |

**Text changes**

`admin-permissions` (desktop dark, desktop light):

```diff
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
- 'link "Status: 1 problem"':
- /url: /status
+ link "System":
+ /url: /system
+ 'link "Status: 3 problems"':
+ /url: /system
- link "Settings, 1 services down":
+ link "Settings":
… 2 more changed line(s)
```

`admin-permissions` (phone dark, phone light):

```diff
- 'link "Status: 1 problem"':
- /url: /status
+ 'link "Status: 3 problems"':
+ /url: /system
- link "monitor_heart Services":
- /url: /status
- link "play_circle Streams":
- /url: /streams
+ link "monitor_heart System":
+ /url: /system
```

`admin` (desktop dark, desktop light):

```diff
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
- 'link "Status: 1 problem"':
- /url: /status
+ link "System":
+ /url: /system
+ 'link "Status: 3 problems"':
+ /url: /system
- link "Settings, 1 services down":
+ link "Settings":
… 2 more changed line(s)
```

`admin` (phone dark, phone light):

```diff
- 'link "Status: 1 problem"':
- /url: /status
+ 'link "Status: 3 problems"':
+ /url: /system
- link "monitor_heart Services":
- /url: /status
- link "play_circle Streams":
- /url: /streams
+ link "monitor_heart System":
+ /url: /system
```

`dashboard` (desktop dark, desktop light):

```diff
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
- 'link "Status: 1 problem"':
- /url: /status
+ link "System":
+ /url: /system
+ 'link "Status: 3 problems"':
+ /url: /system
- link "Settings, 1 services down":
+ link "Settings":
… 2 more changed line(s)
```

`dashboard` (phone dark, phone light):

```diff
- 'link "Status: 1 problem"':
- /url: /status
+ 'link "Status: 3 problems"':
+ /url: /system
- link "monitor_heart Services":
- /url: /status
- link "play_circle Streams":
- /url: /streams
+ link "monitor_heart System":
+ /url: /system
```

`discover` (desktop dark, desktop light):

```diff
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
- 'link "Status: 1 problem"':
- /url: /status
+ link "System":
+ /url: /system
+ 'link "Status: 3 problems"':
+ /url: /system
- link "Settings, 1 services down":
+ link "Settings":
… 2 more changed line(s)
```

`discover` (phone dark, phone light):

```diff
- 'link "Status: 1 problem"':
- /url: /status
+ 'link "Status: 3 problems"':
+ /url: /system
- link "monitor_heart Services":
- /url: /status
- link "play_circle Streams":
- /url: /streams
+ link "monitor_heart System":
+ /url: /system
```

13 more text change(s) in `summary.json` (`text`).
