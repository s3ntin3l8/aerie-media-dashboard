## Visual check

210 shots (55 scenes) compared: **6 changed** in 2 scene(s), 4 new, 0 removed, 200 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `approvals` | changed 2 of 4 | phone: 1445–1470 px, area 279×54 at 38,93 (4.6% of the shot), in `link "To decide"` |
| `requests-everyone` | new 4 of 4 |  |
| `requests` | changed 4 of 4 | desktop: 8218–8518 px, area 632×54 at 770,94 (2.6% of the shot), in `navigation "Which requests" (nav.myreq-switch)`<br>phone: 6560–6767 px, area 279×54 at 38,146 (4.6% of the shot), in `navigation "Which requests" (nav.myreq-switch)` |

**Text changes**

`approvals`:

```diff
- link "Waiting":
+ link "To decide":
+ link "Everyone":
+ /url: /requests?view=everyone
- link "Earlier":
- /url: /requests?view=earlier
```

`requests`:

```diff
- link "Waiting":
+ link "To decide":
+ link "Everyone":
+ /url: /requests?view=everyone
- link "Earlier":
- /url: /requests?view=earlier
```
