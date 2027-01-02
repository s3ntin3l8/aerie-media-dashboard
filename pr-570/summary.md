## Visual check

142 shots (37 scenes) compared: **4 changed** in 1 scene(s), 8 new, 0 removed, 130 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | new 4 of 4 |  |
| `admin` | changed 4 of 4 | desktop: 86237–104241 px, area 1352×810 at 88,90 (84.5% of the shot), in `div.aerie-x-scroll`<br>phone: 28960–42622 px, area 390×710 at 0,75 (84.1% of the shot), in `div.aerie-shell-body` |
| `members` | new 4 of 4 |  |

**Text changes**

`admin`:

```diff
- text: tune Lead operator
- heading "Admin" [level=1]
- text: Manage services, members and what each group can see.
+ navigation "Admin":
+ link "Services":
+ /url: /admin
+ link "People":
+ /url: /admin/people
+ link "Permissions":
+ /url: /admin/permissions
+ link "Activity":
+ /url: /admin/activity
… 9 more changed line(s)
```
