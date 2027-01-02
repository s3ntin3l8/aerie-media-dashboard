## Visual check

170 shots (44 scenes) compared: **7 changed** in 3 scene(s), 4 new, 0 removed, 159 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-key-refused` | changed 1 of 4 | desktop: 23 px, area 5×6 at 872,31 (0% of the shot), in `span.aerie-badge in link "Downloads 1 stuck"` |
| `approvals` | changed 2 of 4 | phone: 413–431 px, area 113×54 at 187,93 (1.9% of the shot), in `link "Earlier"` / `navigation "Which requests" (nav.myreq-switch)` |
| `requests-earlier` | new 4 of 4 |  |
| `requests` | changed 4 of 4 | desktop: 8339–8585 px, area 613×54 at 781,110 (2.6% of the shot), in `navigation "Which requests" (nav.myreq-switch)`<br>phone: 413–431 px, area 113×54 at 187,138 (1.9% of the shot), in `link "Earlier"` / `navigation "Which requests" (nav.myreq-switch)` |

**Text changes**

`admin-key-refused`:

```diff
- link "Downloads 9 stuck":
+ link "Downloads 1 stuck":
```

`approvals`:

```diff
+ link "Earlier":
+ /url: /requests?view=earlier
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
