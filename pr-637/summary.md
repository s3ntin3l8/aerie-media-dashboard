## Visual check

186 shots (49 scenes) compared: **8 changed** in 2 scene(s), 0 new, 0 removed, 178 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `palette-search` | changed 4 of 4 | desktop: 43746–152528 px, area 640×375 at 400,96 (18.5% of the shot), in `presentation (div.sm-items) in group "Titles"` / `listbox "Results"`<br>phone: 32351–261534 px, area 390×844 at 0,0 (100% of the shot), in `presentation (div.sm-items) in group "Titles"` / `div.disc-sections` |
| `palette` | changed 4 of 4 | desktop: 70859–239958 px, area 640×720 at 400,96 (35.6% of the shot), in `presentation (div.sm-items) in group "Go to"` / `region "You're watching" (section.disc-section)`<br>phone: 33107–169579 px, area 390×844 at 0,0 (100% of the shot), in `option "explore Discover" (div.sm-row)` / `div.disc-sections` |

**Text changes**

`palette-search` (desktop dark, desktop light):

```diff
- text: search
- combobox "Search services and pages" [expanded]: harb
- text: esc
+ combobox "Search titles, pages and apps" [expanded]: harb
+ button "Clear"
+ status
- group "Library":
- option "live_tv Harbour Lights 2024 arrow_right_alt" [selected]
+ group "Titles":
+ option "Harbour Lights Series, 2024 24 of 26 episodes" [selected]:
+ mark: Harb
+ text: our Lights Series, 2024 24 of 26 episodes
… 3 more changed line(s)
```

`palette-search` (phone dark, phone light):

```diff
- text: search
- combobox "Search services and pages" [expanded]: harb
- text: esc
+ combobox "Search titles, pages and apps" [expanded]: harb
+ button "Clear"
+ button "Cancel"
+ status
- group "Library":
- option "live_tv Harbour Lights 2024 arrow_right_alt" [selected]
+ group "Titles":
+ option "Harbour Lights Series, 2024 24 of 26 episodes" [selected]:
+ mark: Harb
… 4 more changed line(s)
```

`palette` (desktop dark, desktop light):

```diff
- text: search
- combobox "Search services and pages" [expanded]
- text: esc
+ combobox "Search titles, pages and apps" [expanded]
+ status
- group "Navigate":
- option "explore Discover arrow_right_alt" [selected]
- option "video_library Library"
- option "bookmark Requests"
- option "download Downloads"
- option "monitor_heart System"
- option "tune Settings"
… 55 more changed line(s)
```

`palette` (phone dark, phone light):

```diff
- text: search
- combobox "Search services and pages" [expanded]
- text: esc
+ combobox "Search titles, pages and apps" [expanded]
+ button "Cancel"
+ status
- group "Navigate":
- option "explore Discover arrow_right_alt" [selected]
- option "video_library Library"
- option "bookmark Requests"
- option "download Downloads"
- option "monitor_heart System"
… 56 more changed line(s)
```
