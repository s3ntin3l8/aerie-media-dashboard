## Visual check

194 shots (51 scenes) compared: **14 changed** in 4 scene(s), 0 new, 0 removed, 180 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `library-genre` | changed 4 of 4 | desktop: 454841–463651 px, area 1284×783 at 124,117 (77.6% of the shot), in `div.aerie-lib-list`<br>phone: 130082–139121 px, area 373×626 at 17,159 (70.9% of the shot), in `div.aerie-lib-list` |
| `library-select` | changed 2 of 2 | desktop: 1267–1311 px, area 303×14 at 917,109 (0.3% of the shot), in `div.aerie-lib-tools` |
| `library` | changed 4 of 4 | desktop: 1330–1385 px, area 310×14 at 909,188 (0.3% of the shot), in `div.aerie-lib-tools`<br>phone: 125685–128687 px, area 357×517 at 17,268 (56.1% of the shot), in `div.aerie-lib-list` |
| `title-movie` | changed 4 of 4 | desktop: 692–741 px, area 123×13 at 1285,665 (0.1% of the shot), in `span.title-genres in region "Details"` / `link "Drama"`<br>phone: 21762–23238 px, area 358×481 at 16,58 (52.3% of the shot), in `dl.title-rows in region "Details"` |

**Text changes**

`library-genre` (desktop dark, desktop light):

```diff
- searchbox "Search 16 titles"
+ searchbox "Search 9 titles"
- button "Everything 16" [pressed]
- button "Movies 8"
- button "Series 8"
- button "Missing 6"
+ button "Everything 9" [pressed]
+ button "Movies 5"
+ button "Series 4"
+ button "Missing 4"
+ combobox "Genre":
+ option "All genres"
… 32 more changed line(s)
```

`library-genre` (phone dark, phone light):

```diff
- searchbox "Search 16 titles"
+ searchbox "Search 9 titles"
- button "Everything 16" [pressed]
- button "Movies 8"
- button "Series 8"
- button "Missing 6"
+ button "Everything 9" [pressed]
+ button "Movies 5"
+ button "Series 4"
+ button "Missing 4"
+ combobox "Genre":
+ option "All genres"
… 34 more changed line(s)
```

`library-select`:

```diff
+ combobox "Genre":
+ option "All genres" [selected]
+ option "Drama (9)"
+ option "Family (3)"
+ option "Mystery (3)"
+ option "Adventure (2)"
+ option "Sci-Fi (2)"
+ option "Animation (1)"
+ option "Comedy (1)"
+ option "Crime (1)"
+ option "Fantasy (1)"
+ option "Romance (1)"
… 1 more changed line(s)
```

`library` (desktop dark, desktop light):

```diff
+ combobox "Genre":
+ option "All genres" [selected]
+ option "Drama (9)"
+ option "Family (3)"
+ option "Mystery (3)"
+ option "Adventure (2)"
+ option "Sci-Fi (2)"
+ option "Animation (1)"
+ option "Comedy (1)"
+ option "Crime (1)"
+ option "Fantasy (1)"
+ option "Romance (1)"
… 1 more changed line(s)
```

`library` (phone dark, phone light):

```diff
+ combobox "Genre":
+ option "All genres" [selected]
+ option "Drama (9)"
+ option "Family (3)"
+ option "Mystery (3)"
+ option "Adventure (2)"
+ option "Sci-Fi (2)"
+ option "Animation (1)"
+ option "Comedy (1)"
+ option "Crime (1)"
+ option "Fantasy (1)"
+ option "Romance (1)"
… 2 more changed line(s)
```

`title-movie`:

```diff
- definition: Drama, Romance
+ definition:
+ link "Drama":
+ /url: /library?genre=drama
+ link "Romance":
+ /url: /library?genre=romance
```
