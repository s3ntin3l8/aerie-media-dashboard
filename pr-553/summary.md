## Visual check

142 shots (37 scenes) compared: **6 changed** in 2 scene(s), 4 new, 0 removed, 132 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `leaving-soon` | new 4 of 4 |  |
| `optimize` | changed 2 of 4 | desktop: 371–394 px, area 91×13 at 768,835 (0.1% of the shot), in `div.opt-file in listitem "Salt Meridian Movie 24.6 GB 4K, Dolby V…"` |
| `unwatched` | changed 4 of 4 | desktop: 36558–58863 px, area 1288×420 at 120,468 (41.7% of the shot), in `region "Also marked as leaving soon"` / `list (ul.unw) in tabpanel "deleteNot watched for long"`<br>phone: 5776–13256 px, area 354×126 at 18,659 (13.6% of the shot), in `div.unw-when in listitem "The Far Quay Movie, 2023 Last watched S…"` / `div.unw-actions in tabpanel "deleteNot watched for long"` |

**Text changes**

`optimize`:

```diff
- text: 4K, Dolby Vision, Dolby Atmos Replaced, 60.3 GB saved This version is kept The old file is in the recycle bin.
+ text: 4K, Dolby Vision, Dolby Digital+ Atmos Replaced, 60.3 GB saved This version is kept The old file is in the recy…
```

`unwatched`:

```diff
+ paragraph:
+ text: Nobody asked to keep it
+ 'button "Take off “Leaving soon”: The Far Quay"': Take off
+ region "Also marked as leaving soon":
+ heading "Also marked as leaving soon" [level=2]
+ list:
+ listitem:
+ link "Winter Signal":
+ /url: /library/movie/9111
+ text: Leaving soon, until 24 October
+ 'button "Take off “Leaving soon”: Winter Signal"': Take off
+ listitem:
… 5 more changed line(s)
```
