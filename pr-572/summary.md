## Visual check

142 shots (37 scenes) compared: **12 changed** in 3 scene(s), 0 new, 0 removed, 130 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin-permissions` | changed 4 of 4 | desktop: 92882–96072 px, area 1016×792 at 256,108 (62.1% of the shot), in `div.perm-stack`<br>phone: 39419–43118 px, area 358×646 at 16,139 (70.3% of the shot), in `list (ul.perm-list)` |
| `admin` | changed 4 of 4 | desktop: 354–369 px, area 59×13 at 679,108 (0.1% of the shot), in `navigation "Admin" (nav.aerie-admin-parts)`<br>phone: 29662–43475 px, area 358×646 at 16,139 (70.3% of the shot), in `div.aerie-shell-body` |
| `members` | changed 4 of 4 | desktop: 3129–3337 px, area 457×459 at 499,108 (16.2% of the shot), in `div.aerie-x-scroll`<br>phone: 41040–51793 px, area 358×637 at 16,139 (69.3% of the shot), in `div.member-card` |

**Text changes**

`admin-permissions` (desktop dark, desktop light):

```diff
- link "Visibility":
- /url: /admin/visibility
+ button "visibility See Aerie as a member"
+ button "add Add a group"
- row "Section Friends friends Guests guests Helpers media-helpers Admins admins":
+ row "Section Friends friends Helpers media-helpers Guests guests":
- columnheader "Guests guests":
- text: Guests
- code: guests
- columnheader "Admins admins":
- text: Admins
- code: admins
… 171 more changed line(s)
```

`admin-permissions` (phone dark, phone light):

```diff
- link "Visibility":
- /url: /admin/visibility
- radio "Guests"
- text: Guests
- radio "Admins"
- text: Admins
+ radio "Guests"
+ text: Guests
- text: Requests Read shows their own requests; Write also lets them ask for titles, change or cancel those requests an…
+ text: Apps Plex, Audiobookshelf, Overseerr
+ button "Choose apps for Friends": Choose
+ text: Each app has its own permissions, so don’t give Radarr or Sonarr to anyone who shouldn’t delete.
… 62 more changed line(s)
```

`admin`:

```diff
- link "Visibility":
- /url: /admin/visibility
```

`members`:

```diff
- link "Visibility":
- /url: /admin/visibility
```
