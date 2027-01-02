## Visual check

174 shots (46 scenes) compared: **4 changed** in 2 scene(s), 0 new, 0 removed, 170 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `message-failed-phone` | changed 2 of 2 | phone: 7858–21374 px, area 378×118 at 12,718 (13.6% of the shot), in `list (ul.aerie-messages)` |
| `message-failed` | changed 2 of 2 | desktop: 4650–21166 px, area 932×732 at 477,144 (52.6% of the shot), in `list (ul.aerie-messages)` |

**Text changes**

`message-failed-phone`:

```diff
- alert: It couldn’t be paused. [nzbget] refused to pause the download
+ status
+ region "Messages":
+ list:
+ listitem:
+ alert: It couldn’t be paused. [nzbget] refused to pause the download
+ button "Close"
```

`message-failed`:

```diff
+ status
+ region "Messages":
+ list:
+ listitem:
+ button "Close"
```
