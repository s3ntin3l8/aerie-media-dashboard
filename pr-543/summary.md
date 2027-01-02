## Visual check

142 shots (37 scenes) compared: **18 changed** in 6 scene(s), 24 new, 0 removed, 100 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `announcement` | changed 2 of 4 | desktop: 2031–3496 px, area 346×46 at 1061,854 (1.2% of the shot), in `div.aerie-system-figure in region "Server"` |
| `approvals` | changed 2 of 4 | desktop: 22251–24677 px, area 589×428 at 236,382 (19.5% of the shot), in `list in region "Would like to watch"` |
| `leaving-soon` | new 4 of 4 |  |
| `library-select` | changed 2 of 2 | desktop: 418–432 px, area 94×12 at 1041,110 (0.1% of the shot), in `link "Free up space" (a.btn)` |
| `library` | changed 4 of 4 | desktop: 418–432 px, area 94×12 at 1035,189 (0.1% of the shot), in `link "Free up space" (a.btn)`<br>phone: 134–139 px, area 68×18 at 290,77 (0.4% of the shot), in `span.material-symbols-outlined in link "Free up space"` |
| `optimize-choice` | new 4 of 4 |  |
| `optimize` | new 4 of 4 |  |
| `release-picker` | changed 4 of 4 | desktop: 1130–1165 px, area 411×13 at 331,190 (0.4% of the shot), in `p.releases-current in dialog "Choose a release"`<br>phone: 1087–1127 px, area 337×34 at 15,124 (3.5% of the shot), in `p.releases-current in dialog "Choose a release"` |
| `space-people` | new 4 of 4 |  |
| `space-person` | new 4 of 4 |  |
| `system` | changed 4 of 4 | desktop: 9978–10257 px, area 791×614 at 617,286 (37.5% of the shot), in `link "Free up space" (a.aerie-system-btn)`<br>phone: 19854–31769 px, area 354×383 at 18,402 (41.2% of the shot), in `list (ul.aerie-problems)` / `div.aerie-problem-actions in listitem "warning /mnt/media is 91% full 4.3 TB o…"` |
| `unwatched` | new 4 of 4 |  |

**Text changes**

`announcement`:

```diff
+ link "Free up space":
+ /url: /library/space
- text: 43.7 TB of 48.0 TB used /mnt/archive
+ text: 43.7 TB of 48.0 TB used Full in about 3 months at the current pace /mnt/archive
```

`approvals`:

```diff
+ paragraph: Your titles use 271 GB.
+ paragraph: Milo’s titles use 159 GB. Nobody has watched 48.6 GB of that for 12 months.
+ paragraph: Ada’s titles use 24 GB. Nobody has watched 24 GB of that for 12 months.
```

`library-select`:

```diff
+ link "Free up space":
+ /url: /library/space
```

`library`:

```diff
+ link "Free up space":
+ /url: /library/space
```

`release-picker`:

```diff
- paragraph: "Here now: 1080p Blu-ray, 8.0 GB, DTS-HD MA 5.1, score +620"
+ paragraph: "Here now: 1080p Blu-ray, SDR, 8.0 GB, DTS-HD MA 5.1, English and German, score +620"
```

`system` (desktop dark, desktop light):

```diff
+ link "Free up space":
+ /url: /library/space
- text: 43.7 TB of 48.0 TB used /mnt/archive
+ text: 43.7 TB of 48.0 TB used Full in about 3 months at the current pace /mnt/archive
```

`system` (phone dark, phone light):

```diff
+ link "Free up space":
+ /url: /library/space
+ text: Full in about 3 months at the current pace
```
