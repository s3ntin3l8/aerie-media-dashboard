## Visual check

154 shots (40 scenes) compared: **4 changed** in 1 scene(s), 0 new, 0 removed, 150 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `admin` | changed 4 of 4 | desktop: 74552–100474 px, area 1016×731 at 256,169 (57.3% of the shot), in `div.aerie-x-scroll`<br>phone: 28538–33500 px, area 358×644 at 16,141 (70% of the shot), in `list (ul.admin-svc-list) in region "Services"` |

**Text changes**

`admin` (desktop dark, desktop light):

```diff
- heading "Services" [level=1]
- paragraph: What Aerie connects to, and the key for each.
- link "add Add service":
+ heading "One service isn’t responding." [level=1]
+ paragraph:
+ text: 11 of 12 services answer. qBittorrent isn’t responding, which you can look into in
+ link "System":
+ /url: /system
+ text: .
+ searchbox "Find a service"
+ link "Add a service":
- button "travel_explore Discovered via Traefik 2 expand_more"
… 410 more changed line(s)
```

`admin` (phone dark, phone light):

```diff
- heading "Services" [level=1]
- paragraph: What Aerie connects to, and the key for each.
- link "add Add service":
+ heading "One service isn’t responding." [level=1]
+ paragraph:
+ text: 11 of 12 services answer. qBittorrent isn’t responding, which you can look into in
+ link "System":
+ /url: /system
+ text: .
+ region "Services":
+ heading "Services" [level=2]
+ link "Add":
… 230 more changed line(s)
```
