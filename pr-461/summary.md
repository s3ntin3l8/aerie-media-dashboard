## Visual check

24 shots (7 scenes) compared: **4 changed** in 2 scene(s), 0 new, 0 removed, 20 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `embed-sonarr` | changed 2 of 4 | desktop: 20583–21806 px, area 1440×649 at 0,23 (72.1% of the shot), in `div.aerie-shell-body` |
| `status` | changed 2 of 2 | desktop: 687–714 px, area 904×512 at 190,388 (35.7% of the shot), in `div.custom-scrollbar` |

**Text changes**

`embed-sonarr`:

```diff
- link "Aerie":
+ link "Aerie home":
+ img "sonarr"
+ heading "Sonarr" [level=1]
+ link "Open Sonarr in a new tab":
+ /url: https://sonarr.aerie.example
+ text: open_in_new
+ button "Pin Sonarr": push_pin
- button "arrow_back Services"
- img "sonarr"
- heading "Sonarr" [level=1]
- text: v4.0.14.2939 99.96% · 64ms
… 3 more changed line(s)
```

`status`:

```diff
- text: Plex plex.aerie.example External · launch only 30d 99.96% · 31ms lock LAUNCH
+ text: Plex plex.aerie.example v1.42.1 External · launch only 30d 99.96% · 31ms lock LAUNCH
- text: Audiobookshelf audiobookshelf.aerie.example External · launch only 30d 99.96% · 70ms lock LAUNCH
+ text: Audiobookshelf audiobookshelf.aerie.example v2.19.4 External · launch only 30d 99.96% · 70ms lock LAUNCH
- text: Overseerr overseerr.aerie.example Per-user requests 30d 99.96% · 153ms lock LAUNCH
+ text: Overseerr overseerr.aerie.example v1.34.0 Per-user requests 30d 99.96% · 153ms lock LAUNCH
- text: Sonarr sonarr.aerie.example TV automation 30d 99.96% · 64ms lock LAUNCH
+ text: Sonarr sonarr.aerie.example v4.0.14.2939 TV automation 30d 99.96% · 64ms lock LAUNCH
- text: Radarr radarr.aerie.example Movie automation 30d 99.96% · 30ms lock LAUNCH
+ text: Radarr radarr.aerie.example v5.21.1.9799 Movie automation 30d 99.96% · 30ms lock LAUNCH
- text: Prowlarr prowlarr.aerie.example Indexer manager 30d 99.96% · 31ms lock LAUNCH
+ text: Prowlarr prowlarr.aerie.example v1.32.2 Indexer manager 30d 99.96% · 31ms lock LAUNCH
… 18 more changed line(s)
```
