## Visual check

102 shots (26 scenes) compared: **8 changed** in 2 scene(s), 4 new, 0 removed, 90 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `release-picker` | new 4 of 4 |  |
| `title-movie` | changed 4 of 4 | desktop: 3488–4157 px, area 776×45 at 153,68 (2.7% of the shot), in `div.title-actions`<br>phone: 839–848 px, area 164×15 at 115,744 (0.7% of the shot), in `div.title-actions` |
| `title-series` | changed 4 of 4 | desktop: 12039–12234 px, area 705×661 at 680,239 (36% of the shot), in `list "Episodes of Season 3"`<br>phone: 6507–6517 px, area 336×614 at 21,57 (62.7% of the shot), in `list "Episodes of Season 3"` |

**Text changes**

`title-movie` (desktop dark, desktop light):

```diff
+ button "list Choose a release"
```

`title-movie` (phone dark, phone light):

```diff
+ button "bolt Search automatically"
+ status
- button "bolt Search automatically"
- status
+ button "list Choose a release"
```

`title-series`:

```diff
+ button "list Choose a release"
+ button "Choose a release for episode 1": list
+ button "Choose a release for episode 2": list
+ button "Choose a release for episode 3": list
+ button "Choose a release for episode 4": list
+ button "Choose a release for episode 5": list
+ button "Choose a release for episode 6": list
+ button "Choose a release for episode 7": list
+ button "Choose a release for episode 8": list
+ button "Choose a release for episode 9": list
+ button "Choose a release for episode 10": list
```
