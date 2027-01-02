## Visual check

94 shots (24 scenes) compared: **52 changed** in 14 scene(s), 36 new, 0 removed, 6 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | changed 4 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2135–2234 px, area 325×45 at 31,791 (4.4% of the shot), in `span.perm-muted in listitem "Approvals Read shows everyone's request…"` |
| `admin` | changed 4 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2135–2234 px, area 325×45 at 31,791 (4.4% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `announcement` | changed 4 of 4 | desktop: 68487–69074 px, area 560×739 at 440,12 (31.9% of the shot), in `form in dialog "Tell everyone"`<br>phone: 25722–38868 px, area 390×506 at 0,236 (60% of the shot), in `list (ul.aerie-problems)` |
| `approvals` | new 4 of 4 |  |
| `dashboard` | changed 4 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2135–2234 px, area 325×45 at 31,791 (4.4% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `discover` | changed 4 of 4 | desktop: 66929–67498 px, area 1271×886 at 128,14 (86.9% of the shot), in `div.disc-sections` / `region "Your requests" (section.disc-section)`<br>phone: 29005–29449 px, area 353×419 at 18,417 (44.9% of the shot), in `region "Your requests" (section.disc-section)` |
| `downloads-remove` | new 4 of 4 |  |
| `downloads` | new 4 of 4 |  |
| `embed-sonarr` | changed 2 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)` |
| `following` | new 4 of 4 |  |
| `members` | changed 4 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2135–2234 px, area 325×45 at 31,791 (4.4% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `notifications` | new 4 of 4 |  |
| `report-dialog` | new 4 of 4 |  |
| `request-dialog` | changed 2 of 4 | desktop: 5852–7248 px, area 436×44 at 492,12 (1.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)` |
| `requests` | changed 4 of 4 | desktop: 7483–7735 px, area 870×400 at 513,14 (26.9% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 35954–37038 px, area 354×434 at 18,402 (46.7% of the shot), in `region "On their way" (section.myreq-group)` |
| `search` | changed 4 of 4 | desktop: 6414–6667 px, area 434×40 at 495,14 (1.3% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2329–2426 px, area 326×45 at 30,791 (4.5% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `simple-status` | changed 4 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2135–2234 px, area 325×45 at 31,791 (4.4% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `streams-details` | changed 4 of 4 | desktop: 40831–40854 px, area 1288×874 at 120,26 (86.9% of the shot), in `listitem "live_tv Milo Brandt Midnight Ledger S01…"`<br>phone: 3255–3685 px, area 352×105 at 19,731 (11.2% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `streams` | changed 4 of 4 | desktop: 2180–2289 px, area 416×16 at 513,26 (0.5% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2135–2234 px, area 325×45 at 31,791 (4.4% of the shot), in `div.aerie-watch-who in link "movie Demo Friend Lantern Street Movie,…"` |
| `surprise` | new 4 of 4 |  |
| `system` | changed 4 of 4 | desktop: 6247–6502 px, area 433×40 at 513,14 (1.3% of the shot), in `navigation "Primary" (nav.aerie-top-nav)`<br>phone: 2198–2304 px, area 325×45 at 31,791 (4.4% of the shot), in `navigation "Primary" (nav.aerie-bottom-nav)` |
| `title-movie` | new 4 of 4 |  |
| `title-series` | new 4 of 4 |  |

**Text changes**

`admin-permissions` (desktop dark, desktop light):

```diff
- link "Requests 3 waiting":
+ link "Requests 5 waiting":
+ link "Downloads 2 stuck":
+ /url: /downloads
+ status
```

`admin-permissions` (phone dark, phone light):

```diff
+ status
- link "bookmark 3 waiting Requests":
+ link "bookmark 5 waiting Requests":
+ link "download 2 stuck Downloads":
+ /url: /downloads
```

`admin` (desktop dark, desktop light):

```diff
- link "Requests 3 waiting":
+ link "Requests 5 waiting":
+ link "Downloads 2 stuck":
+ /url: /downloads
+ status
```

`admin` (phone dark, phone light):

```diff
+ status
- link "bookmark 3 waiting Requests":
+ link "bookmark 5 waiting Requests":
+ link "download 2 stuck Downloads":
+ /url: /downloads
```

`announcement` (desktop dark, desktop light):

```diff
- link "Requests 3 waiting":
+ link "Requests 5 waiting":
+ link "Downloads 2 stuck":
+ /url: /downloads
+ status
+ strong: Also notify
+ text: Sent to people’s devices once, when it starts.
+ checkbox "Also notify Sent to people’s devices once, when it starts."
```

`announcement` (phone dark, phone light):

```diff
+ status
- link "bookmark 3 waiting Requests":
+ link "bookmark 5 waiting Requests":
+ link "download 2 stuck Downloads":
+ /url: /downloads
+ strong: Also notify
+ text: Sent to people’s devices once, when it starts.
+ checkbox "Also notify Sent to people’s devices once, when it starts."
```

`dashboard` (desktop dark, desktop light):

```diff
- link "Requests 3 waiting":
+ link "Requests 5 waiting":
+ link "Downloads 2 stuck":
+ /url: /downloads
+ status
+ link "Open Downloads":
+ /url: /downloads
+ text: See all
```

`dashboard` (phone dark, phone light):

```diff
+ status
+ link "Open Downloads":
+ /url: /downloads
+ text: See all
- link "bookmark 3 waiting Requests":
+ link "bookmark 5 waiting Requests":
+ link "download 2 stuck Downloads":
+ /url: /downloads
```

18 more text change(s) in `summary.json` (`text`).
