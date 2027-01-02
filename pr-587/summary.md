## Visual check

170 shots (44 scenes) compared: **20 changed** in 7 scene(s), 16 new, 0 removed, 134 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `approvals` | changed 2 of 4 | phone: 413–431 px, area 113×54 at 187,93 (1.9% of the shot), in `link "Earlier"` / `navigation "Which requests" (nav.myreq-switch)` |
| `discover` | changed 4 of 4 | desktop: 41730–42752 px, area 1271×300 at 128,600 (29.4% of the shot), in `div.disc-sections`<br>phone: 18771–19724 px, area 353×304 at 18,481 (32.6% of the shot), in `region "You're watching" (section.disc-section)` |
| `downloads-import-all` | new 4 of 4 |  |
| `downloads-import` | new 4 of 4 |  |
| `downloads` | changed 4 of 4 | desktop: 80602–466871 px, area 1288×611 at 120,289 (60.7% of the shot), in `list (ul.aerie-dl-list) in region "On their way"`<br>phone: 28150–37873 px, area 354×439 at 18,326 (47.2% of the shot), in `listitem "movie warning Winter Signal 2019 Nobody…" (li.aerie-dl-stuck)` |
| `home-watching` | new 4 of 4 |  |
| `leaving-soon` | changed 2 of 4 | desktop: 2770–3502 px, area 837×756 at 129,69 (48.8% of the shot), in `list "Your watchlist" (ul.disc-row)` |
| `report-dialog` | changed 2 of 4 | desktop: 15850–40838 px, area 1271×302 at 125,598 (29.6% of the shot), in `div.disc-sections` |
| `requests-earlier` | new 4 of 4 |  |
| `requests` | changed 4 of 4 | desktop: 8339–8585 px, area 613×54 at 781,110 (2.6% of the shot), in `navigation "Which requests" (nav.myreq-switch)`<br>phone: 413–431 px, area 113×54 at 187,138 (1.9% of the shot), in `link "Earlier"` / `navigation "Which requests" (nav.myreq-switch)` |
| `surprise` | changed 2 of 4 | desktop: 15219–39541 px, area 1271×302 at 125,598 (29.6% of the shot), in `div.disc-sections` |

**Text changes**

`approvals`:

```diff
+ link "Earlier":
+ /url: /requests?view=earlier
```

`discover` (desktop dark, desktop light):

```diff
+ text: S02E05, Paper Boats Living Room TV, at home
+ paragraph: A fishing town's lighthouse keepers keep each other's secrets through three stormy winters.
+ paragraph: 24 min left
+ paragraph: 4K Dolby Vision, plays as it is
```

`discover` (phone dark, phone light):

```diff
+ text: S02E05, Paper Boats Living Room TV, at home
+ paragraph: 24 min left
+ paragraph: 4K Dolby Vision, plays as it is
```

`downloads`:

```diff
- heading "Copper Hollow S01E05" [level=3]:
- link "Copper Hollow":
- /url: /library/series/79209
- text: S01E05
- paragraph: It’s downloaded, but it isn’t clear which episode it is.
- group: What it says ▾
- group: Details ▾
- button "Choose the episode"
- button "Remove Copper Hollow S01E05": Remove
- listitem:
- text: live_tv
- heading "Copper Hollow S01E01" [level=3]:
… 77 more changed line(s)
```

`leaving-soon`:

```diff
+ text: S02E05, Paper Boats Living Room TV, at home
+ paragraph: A fishing town's lighthouse keepers keep each other's secrets through three stormy winters.
+ paragraph: 24 min left
+ paragraph: 4K Dolby Vision, plays as it is
```

`report-dialog`:

```diff
+ text: S02E05, Paper Boats Living Room TV, at home
+ paragraph: A fishing town's lighthouse keepers keep each other's secrets through three stormy winters.
+ paragraph: 24 min left
+ paragraph: 4K Dolby Vision, plays as it is
```

`requests`:

```diff
+ link "Earlier":
+ /url: /requests?view=earlier
+ region "Earlier":
+ heading "Earlier" [level=2]
+ list:
+ listitem:
+ heading "Second Harvest Movie, 2025" [level=3]:
+ link "Second Harvest":
+ /url: /library/movie/9105
+ text: Movie, 2025
+ paragraph: Here
+ paragraph: You asked on 1 August 2026.
… 22 more changed line(s)
```

`surprise`:

```diff
+ text: S02E05, Paper Boats Living Room TV, at home
+ paragraph: A fishing town's lighthouse keepers keep each other's secrets through three stormy winters.
+ paragraph: 24 min left
+ paragraph: 4K Dolby Vision, plays as it is
```
