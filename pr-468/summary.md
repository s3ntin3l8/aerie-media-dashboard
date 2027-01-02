## Visual check

62 shots (16 scenes) compared: **37 changed** in 10 scene(s), 24 new, 0 removed, 1 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | changed 4 of 4 | desktop: 2631–2796 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2320–2433 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `admin` | changed 4 of 4 | desktop: 2631–2796 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2320–2433 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `announcement` | new 4 of 4 |  |
| `approvals` | changed 4 of 4 | desktop: 155530–166621 px, area 1352×886 at 88,14 (92.4% of the shot), in `list in region "Would like to watch"`<br>phone: 71433–71770 px, area 355×815 at 18,21 (87.9% of the shot), in `list in region "Would like to watch"`<br>axe `color-contrast` fixed (4 nodes) (phone light) |
| `apps-sheet` | changed 1 of 2 | phone: 513 px, area 84×11 at 180,24 (0.3% of the shot), in `link "warning 3 problems Status: 3 problems" (a.aerie-status-chip)` |
| `dashboard` | changed 4 of 4 | desktop: 2653–2808 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2320–2433 px, area 327×815 at 31,21 (81% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `discover` | changed 4 of 4 | desktop: 160526–160537 px, area 1272×886 at 128,14 (87% of the shot), in `div.disc-sections`<br>phone: 28055–28810 px, area 353×815 at 18,21 (87.4% of the shot), in `list (ul.disc-requests) in region "Your requests"` |
| `embed-sonarr` | changed 4 of 4 | desktop: 2653–2808 px, area 837×27 at 530,15 (1.7% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 357–379 px, area 89×14 at 176,21 (0.4% of the shot), in `link "warning 3 problems Status: 3 problems" (a.aerie-status-chip)` |
| `members` | new 4 of 4 |  |
| `request-dialog` | new 4 of 4 |  |
| `requests` | changed 4 of 4 | desktop: 142916–157615 px, area 1352×886 at 88,14 (92.4% of the shot), in `region "On their way" (section.myreq-group)`<br>phone: 70849–72696 px, area 355×815 at 18,21 (87.9% of the shot), in `region "On their way" (section.myreq-group)`<br>axe `color-contrast` fixed (4 nodes) (phone light) |
| `search` | new 4 of 4 |  |
| `simple-status` | new 4 of 4 |  |
| `streams-details` | changed 4 of 4 | desktop: 423858–530940 px, area 1352×886 at 88,14 (92.4% of the shot), in `list (ul.aerie-watch-list)`<br>phone: 44447–46333 px, area 354×815 at 18,21 (87.7% of the shot), in `dl.aerie-watch-rows` |
| `streams` | changed 4 of 4 | desktop: 445746–541222 px, area 1352×886 at 88,14 (92.4% of the shot), in `list (ul.aerie-watch-list)`<br>phone: 47749–52458 px, area 354×815 at 18,21 (87.7% of the shot), in `list (ul.aerie-watch-list)` |
| `system` | new 4 of 4 |  |

**Text changes**

`admin-permissions` (desktop dark, desktop light):

```diff
- link "Requests 2 waiting":
+ link "Requests 3 waiting":
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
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
+ 'link "Status: 3 problems"':
+ /url: /system
- link "bookmark 2 waiting Requests":
+ link "bookmark 3 waiting Requests":
- link "monitor_heart Services":
- /url: /status
- link "play_circle Streams":
- /url: /streams
+ link "monitor_heart System":
+ /url: /system
```

`admin` (desktop dark, desktop light):

```diff
- link "Requests 2 waiting":
+ link "Requests 3 waiting":
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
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
+ 'link "Status: 3 problems"':
+ /url: /system
- link "bookmark 2 waiting Requests":
+ link "bookmark 3 waiting Requests":
- link "monitor_heart Services":
- /url: /status
- link "play_circle Streams":
- /url: /streams
+ link "monitor_heart System":
+ /url: /system
```

`approvals` (desktop dark, desktop light):

```diff
- link "Requests 2 waiting":
+ link "Requests 3 waiting":
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
+ link "System":
+ /url: /system
+ 'link "Status: 3 problems"':
+ /url: /system
- link "Settings, 1 services down":
+ link "Settings":
… 137 more changed line(s)
```

`approvals` (phone dark, phone light):

```diff
+ 'link "Status: 3 problems"':
+ /url: /system
- text: All members
- heading "Requests" [level=1]
- text: Pending 3 pending Approved 13 check_circle Avail. 6 task_alt Issues 2 report
- button "All 19"
- button "Pending 3"
- button "Approved 13"
- button "Available 6"
- button "Processing 7"
- button "Failed 0"
- button "swap_vert Date"
… 135 more changed line(s)
```

`apps-sheet`:

```diff
+ 'link "Status: 3 problems"':
+ /url: /system
```

`dashboard` (desktop dark):

```diff
- link "Requests 2 waiting":
+ link "Requests 3 waiting":
- link "Services":
- /url: /status
- link "Streams":
- /url: /streams
+ link "System":
+ /url: /system
+ 'link "Status: 3 problems"':
+ /url: /system
- link "Settings, 1 services down":
+ link "Settings":
… 13 more changed line(s)
```

12 more text change(s) in `summary.json` (`text`).
