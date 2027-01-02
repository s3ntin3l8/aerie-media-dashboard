## Visual check

182 shots (48 scenes) compared: **8 changed** in 2 scene(s), 4 new, 0 removed, 170 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `announcement` | changed 4 of 4 | desktop: 53015–81812 px, area 1288×660 at 120,240 (65.6% of the shot), in `table (table.aerie-system-table) in region "Services"`<br>phone: 57–1120 px, area 233×36 at 89,195 (2.5% of the shot), in `heading "qBittorrent isn’t responding"` |
| `system-dismissed` | new 4 of 4 |  |
| `system` | changed 4 of 4 | desktop: 124783–134669 px, area 1288×698 at 120,202 (69.4% of the shot), in `table (table.aerie-system-table) in region "Services"`<br>phone: 32486–49242 px, area 354×591 at 18,194 (63.6% of the shot), in `list (ul.aerie-problems)` / `listitem "warning /mnt/media is 91% full 4.3 TB o…"` |

**Text changes**

`announcement` (desktop dark, desktop light):

```diff
+ 'button "Dismiss: qBittorrent isn’t responding"'
+ 'button "Dismiss: /mnt/media is 91% full"'
+ 'button "Dismiss: Sonarr reports a warning"'
+ button "1 dismissed"
+ row "Radarr Automation 0 of the last 30 checks failed Running 30 ms 100%":
+ cell "Radarr Automation":
+ button "Radarr Automation":
+ strong: Radarr
+ text: Automation
+ cell "0 of the last 30 checks failed":
+ img "0 of the last 30 checks failed"
+ cell "Running"
… 12 more changed line(s)
```

`announcement` (phone dark, phone light):

```diff
+ 'button "Dismiss: qBittorrent isn’t responding"'
+ 'button "Dismiss: /mnt/media is 91% full"'
+ 'button "Dismiss: Sonarr reports a warning"'
+ button "1 dismissed"
+ button "Radarr Running":
+ strong: Radarr
+ text: Running
+ listitem:
- text: Running
- listitem:
- button "Radarr Running":
- strong: Radarr
```

`system` (desktop dark, desktop light):

```diff
+ 'button "Dismiss: qBittorrent isn’t responding"'
+ 'button "Dismiss: /mnt/media is 91% full"'
+ 'button "Dismiss: Sonarr reports a warning"'
+ button "1 dismissed"
+ row "Radarr Automation 0 of the last 30 checks failed Running 30 ms 100%":
+ cell "Radarr Automation":
+ button "Radarr Automation":
+ strong: Radarr
+ text: Automation
+ cell "0 of the last 30 checks failed":
+ img "0 of the last 30 checks failed"
+ cell "Running"
… 12 more changed line(s)
```

`system` (phone dark, phone light):

```diff
+ 'button "Dismiss: qBittorrent isn’t responding"'
+ 'button "Dismiss: /mnt/media is 91% full"'
+ 'button "Dismiss: Sonarr reports a warning"'
+ button "1 dismissed"
+ button "Radarr Running":
+ strong: Radarr
+ text: Running
+ listitem:
- text: Running
- listitem:
- button "Radarr Running":
- strong: Radarr
```
