## Visual check

62 shots (16 scenes) compared: **8 changed** in 2 scene(s), 0 new, 0 removed, 54 identical.

| Scene | Result | Where and what |
| --- | --- | --- |
| `streams-details` | changed 4 of 4 | desktop: 418387–525732 px, area 1352×809 at 88,91 (84.4% of the shot), in `list (ul.aerie-watch-list)`<br>phone: 41905–43917 px, area 354×720 at 18,65 (77.4% of the shot), in `dl.aerie-watch-rows` |
| `streams` | changed 4 of 4 | desktop: 440275–536013 px, area 1352×809 at 88,91 (84.4% of the shot), in `list (ul.aerie-watch-list)`<br>phone: 45207–50042 px, area 354×720 at 18,65 (77.4% of the shot), in `list (ul.aerie-watch-list)` |

**Text changes**

`streams-details` (desktop dark, desktop light):

```diff
- button "arrow_back Dashboard"
- text: play_circle Tautulli / Plex · streams
- heading "Streams" [level=1]
- button "Live"
- button "History"
- text: 4 Streaming 1 Transcoding 3 Direct 2 Remote (WAN) 46.1 Mbps total 25.7 Mbps WAN
- img "plex"
- text: Plex live_tv
+ link "System":
+ /url: /system
+ heading "Four people are watching." [level=1]
+ switch "Technical details" [checked]
… 173 more changed line(s)
```

`streams-details` (phone dark, phone light):

```diff
- heading "Streams" [level=1]
- button "Live"
- button "History"
+ link "Who's watching":
+ /url: /streams
- img "Harbour Lights"
- text: play_arrow Harbour Lights Paper Boats · Living Room TV S2 · E5 2024 TV-14 Drama
- img "Demo Admin"
- text: Demo Admin 28:04 52:00 DIRECT 4k · Dolby Vision · 24p 22.0 → 20.4 Mbps Video HEVC Audio EAC3 5.1 Container mkv …
- text: play_arrow Midnight Ledger Low Water · iPad S1 · E7 2023 TV-14 Crime
- img "Milo Brandt"
- text: Milo Brandt 15:30 50:00 TRANSCODE 4k · HDR10 · 24p 58.0 → 7.7 Mbps Video HEVC → H264 Audio TRUEHD 7.1 → AAC 2.0…
… 41 more changed line(s)
```

`streams` (desktop dark, desktop light):

```diff
- button "arrow_back Dashboard"
- text: play_circle Tautulli / Plex · streams
- heading "Streams" [level=1]
- button "Live"
- button "History"
- text: 4 Streaming 1 Transcoding 3 Direct 2 Remote (WAN) 46.1 Mbps total 25.7 Mbps WAN
- img "plex"
- text: Plex live_tv
+ link "System":
+ /url: /system
+ heading "Four people are watching." [level=1]
+ switch "Technical details"
… 93 more changed line(s)
```

`streams` (phone dark, phone light):

```diff
- heading "Streams" [level=1]
- button "Live"
- button "History"
+ link "System":
+ /url: /system
+ heading "Four people are watching." [level=1]
+ paragraph:
+ strong: 46 Mbps
+ text: 26 Mbps over the internet
+ list:
+ listitem:
+ link "live_tv Harbour Lights Demo Admin Demo Admin Harbour Lights S02E05 Living Room TV, at home 24 min left 20 Mbps …
… 85 more changed line(s)
```
