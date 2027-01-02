## Visual check

146 shots (38 scenes) compared: **4 changed** in 1 scene(s), 0 new, 0 removed, 142 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `members` | changed 4 of 4 | desktop: 79397–83618 px, area 1016×665 at 256,234 (52.1% of the shot), in `div.aerie-x-scroll`<br>phone: 35424–39443 px, area 358×570 at 16,215 (62% of the shot), in `list (ul.member-list)`<br>axe `color-contrast` fixed (4 nodes) (desktop dark, desktop light) |

**Text changes**

`members` (desktop dark, desktop light):

```diff
- paragraph: Requests approved automatically start downloading straight away. The others wait for an OK in Requests.
+ paragraph:
+ text: Automatic requests start downloading straight away. The others wait for you in
+ link "Requests":
+ /url: /requests
+ text: .
- row "Person Movies Series Limits":
+ row "Person Movies Series Limit":
- columnheader "Limits"
+ columnheader "Limit"
- row "Noah Reyes Noah Reyes noah@aerie.example group friends link linked Movies for Noah Reyes Series for Noah Reyes R…
- cell "Noah Reyes Noah Reyes noah@aerie.example group friends link linked":
… 167 more changed line(s)
```

`members` (phone dark, phone light):

```diff
- paragraph: Requests approved automatically start downloading straight away. The others wait for an OK in Requests.
- img "Noah Reyes"
- text: Noah Reyes noah@aerie.example group friends link linked Movies
- radiogroup "Movies for Noah Reyes":
- radio "Needs an OK"
- text: Needs an OK
- radio "Approved automatically" [checked]
- text: Approved automatically
- text: Series
- radiogroup "Series for Noah Reyes":
- radio "Needs an OK"
- text: Needs an OK
… 134 more changed line(s)
```
