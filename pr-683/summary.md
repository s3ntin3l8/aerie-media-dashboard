## Visual check

210 shots (55 scenes) compared: **6 changed** in 2 scene(s), 0 new, 0 removed, 204 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `leaving-soon` | changed 2 of 4 | phone: 2302–2390 px, area 374×394 at 16,336 (44.8% of the shot), in `list "Leaving soon" (ul.disc-row)` |
| `title-movie` | changed 4 of 4 | desktop: 266391–302070 px, area 1288×831 at 120,68 (82.6% of the shot), in `list "More like this" (ul.disc-row)`<br>phone: 64439–70782 px, area 374×654 at 16,62 (74.3% of the shot), in `list "More like this" (ul.disc-row)` |

**Text changes**

`leaving-soon`:

```diff
+ region "Because you watched Harbour Lights":
+ heading "Because you watched Harbour Lights" [level=2]
+ list "Because you watched Harbour Lights":
+ listitem:
+ link "The Paper Harbour":
+ /url: /library/series/79208
+ text: Series, 2011
+ button "Request The Paper Harbour": add Request
+ listitem:
+ link "The Long Thaw":
+ /url: /library/series/79202
+ text: Series, 2023 6 of 10 episodes
… 17 more changed line(s)
```

`title-movie`:

```diff
+ region "More like this":
+ heading "More like this" [level=2]
+ list "More like this":
+ listitem:
+ link "Fourth Ferry":
+ /url: /library/movie/9103
+ text: Movie, 2022
+ button "Request Fourth Ferry": add Request
+ listitem:
+ link "Winter Signal":
+ /url: /library/movie/9111
+ text: Movie, 2019 check In the library
… 17 more changed line(s)
```
