## Visual check

190 shots (50 scenes) compared: **8 changed** in 4 scene(s), 0 new, 0 removed, 182 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `release-picker` | changed 2 of 4 | desktop: 574–10823 px, area 1290×290 at 118,610 (28.9% of the shot), in `div.title-body` / `dl.title-rows in region "File"` |
| `title-movie` | changed 2 of 4 | desktop: 34897–40203 px, area 1320×74 at 120,68 (7.5% of the shot), in `list (ul.title-cast) in region "Cast"` |
| `title-remove-files` | changed 2 of 4 | desktop: 3476–24678 px, area 1290×338 at 118,562 (33.6% of the shot), in `div.title-body` |
| `title-remove` | changed 2 of 4 | desktop: 3733–24989 px, area 1290×338 at 118,562 (33.6% of the shot), in `div.title-body` |

**Text changes**

`release-picker`:

```diff
+ link "smart_display Trailer open_in_new":
+ /url: https://www.youtube.com/watch?v=demo-tram-01
+ region "Cast":
+ heading "Cast" [level=2]
+ paragraph: Directed by Marit Solberg
+ list:
+ listitem:
+ strong: Edda Marlow
+ text: Inspector Vale
+ listitem:
+ strong: Tobin Ash
+ text: The driver
… 18 more changed line(s)
```

`title-movie`:

```diff
+ link "smart_display Trailer open_in_new":
+ /url: https://www.youtube.com/watch?v=demo-tram-01
+ region "Cast":
+ heading "Cast" [level=2]
+ paragraph: Directed by Marit Solberg
+ list:
+ listitem:
+ strong: Edda Marlow
+ text: Inspector Vale
+ listitem:
+ strong: Tobin Ash
+ text: The driver
… 18 more changed line(s)
```

`title-remove-files`:

```diff
+ link "smart_display Trailer open_in_new":
+ /url: https://www.youtube.com/watch?v=demo-tram-01
+ region "Cast":
+ heading "Cast" [level=2]
+ paragraph: Directed by Marit Solberg
+ list:
+ listitem:
+ strong: Edda Marlow
+ text: Inspector Vale
+ listitem:
+ strong: Tobin Ash
+ text: The driver
… 18 more changed line(s)
```

`title-remove`:

```diff
+ link "smart_display Trailer open_in_new":
+ /url: https://www.youtube.com/watch?v=demo-tram-01
+ region "Cast":
+ heading "Cast" [level=2]
+ paragraph: Directed by Marit Solberg
+ list:
+ listitem:
+ strong: Edda Marlow
+ text: Inspector Vale
+ listitem:
+ strong: Tobin Ash
+ text: The driver
… 18 more changed line(s)
```
