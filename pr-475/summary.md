## Visual check

44 shots (12 scenes) compared: **8 changed** in 2 scene(s), 0 new, 0 removed, 36 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `discover` | changed 4 of 4 | desktop: 24205–24411 px, area 1200×783 at 128,33 (72.5% of the shot), in `list (ul.disc-requests) in region "Your requests"`<br>phone: 15546–15667 px, area 227×226 at 18,577 (15.6% of the shot), in `listitem "Salt Meridian Movie, 2023 check Ready t…"` |
| `requests` | changed 4 of 4 | desktop: 135187–145291 px, area 1352×867 at 88,33 (90.4% of the shot), in `list in region "On their way"`<br>phone: 70817–71947 px, area 355×740 at 18,63 (79.8% of the shot), in `region "On their way" (section.myreq-group)`<br>axe `color-contrast` fixed (4 nodes) (phone light) |

**Text changes**

`discover` (desktop dark, desktop light):

```diff
- link "Requests 2 waiting":
+ link "Requests 3 waiting":
- /url: /requests
+ /url: /requests?view=yours
- listitem: Under the Tin Moon Movie, 2026 Waiting for approval
- listitem: Brightwater Station Season 1 On its way
- listitem: Night Tram to Veldt Movie, 2025 On its way
+ listitem: Salt Meridian Movie, 2023 check Ready to watch
+ listitem: Under the Tin Moon Movie, 2026 schedule Waiting for an OK
+ listitem: Brightwater Station Season 1 schedule Waiting for release, 24 November
```

`discover` (phone dark, phone light):

```diff
- /url: /requests
+ /url: /requests?view=yours
- listitem: Under the Tin Moon Movie, 2026 Waiting for approval
- listitem: Brightwater Station Season 1 On its way
- listitem: Night Tram to Veldt Movie, 2025 On its way
+ listitem: Salt Meridian Movie, 2023 check Ready to watch
+ listitem: Under the Tin Moon Movie, 2026 schedule Waiting for an OK
+ listitem: Brightwater Station Season 1 schedule Waiting for release, 24 November
- link "bookmark 2 waiting Requests":
+ link "bookmark 3 waiting Requests":
```

`requests` (desktop dark, desktop light):

```diff
- link "Requests 2 waiting":
+ link "Requests 3 waiting":
- text: playlist_add All members
- heading "Requests & Approvals" [level=1]
- text: Approve incoming requests and track fulfilment across all members.
- button "search Search movies & shows to request…"
- button "open_in_full Open Overseerr"
- text: Pending pending 3 Approved check_circle 13 Available download_done 6 Open issues report 2
- button "all 19"
- button "pending 3"
- button "approved 13"
- button "available 6"
… 139 more changed line(s)
```

`requests` (phone dark, phone light):

```diff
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
- button "group All 19"
- button "Demo Admin Demo Admin 6":
… 135 more changed line(s)
```
