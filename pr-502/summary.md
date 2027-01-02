## Visual check

94 shots (24 scenes) compared: **8 changed** in 2 scene(s), 0 new, 0 removed, 86 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `title-movie` | changed 4 of 4 | desktop: 85449–89037 px, area 1312×350 at 128,68 (35.4% of the shot), in `banner (header.title-hero)`<br>phone: 2889–2980 px, area 354×701 at 18,57 (75.4% of the shot), in `div.title-actions` |
| `title-series` | changed 4 of 4 | desktop: 160922–363654 px, area 1312×832 at 128,68 (84.2% of the shot), in `div#title-season-3 in listitem "expand_less Season 3 10 episodes, 24.4 …"` / `list "Episodes of Season 3"`<br>phone: 20843–21978 px, area 354×757 at 18,57 (81.4% of the shot), in `list "Episodes of Season 3"` |

**Text changes**

`title-movie` (desktop dark, desktop light):

```diff
+ button "bolt Search automatically"
+ status
- term: Monitoring
- definition: Monitored
+ switch "Look for better versions" [checked]
```

`title-movie` (phone dark, phone light):

```diff
- term: Monitoring
- definition: Monitored
+ switch "Look for better versions" [checked]
+ status
+ button "bolt Search automatically"
```

`title-series` (desktop dark, desktop light):

```diff
+ button "bolt Search automatically"
+ status
+ switch "Look for better versions, Season 3" [checked]
+ button "bolt Search automatically"
+ status
+ switch "Look for better versions, episode 1" [checked]
+ button "Search automatically for episode 1": bolt
+ status
+ switch "Look for better versions, episode 2" [checked]
+ button "Search automatically for episode 2": bolt
+ status
+ switch "Look for better versions, episode 3" [checked]
… 26 more changed line(s)
```

`title-series` (phone dark, phone light):

```diff
+ switch "Look for better versions, Season 3" [checked]
+ button "bolt Search automatically"
+ status
+ switch "Look for better versions, episode 1" [checked]
+ button "Search automatically for episode 1": bolt
+ status
+ switch "Look for better versions, episode 2" [checked]
+ button "Search automatically for episode 2": bolt
+ status
+ switch "Look for better versions, episode 3" [checked]
+ button "Search automatically for episode 3": bolt
+ status
… 26 more changed line(s)
```
