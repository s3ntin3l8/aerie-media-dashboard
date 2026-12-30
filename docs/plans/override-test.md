# Can a hand-picked release replace a file with a higher score?

Yes, for movies in Radarr. Sonarr wasn't tried. Tested on 2026-12-30 on a real installation, with
Aerie's own buttons: "Choose a release" on the title's page, then "Choose the movie" and "Import" in
Downloads. Radarr was 7.0.3.10918, Aerie the `edge` image of that day (after 1.3, before 1.4.0).

## What happened

| Step | Result |
| --- | --- |
| Take a release with a lower custom-format score | Radarr accepts it and the download starts. |
| Automatic import | Refused: "Not a Custom Format upgrade for existing movie file(s)", followed by both scores (in one case 8850 against 8950). |
| Import by hand | Works. The new file is in place. |
| The old file, with Radarr's recycle bin on | It is in the recycle bin. |
| Another release, which Radarr imported by itself | The new file replaced the old one, and the old one is in the recycle bin too. |

An earlier import by hand was done without a recycle bin. It worked the same way, but nothing was
there to keep the old file.

## Not tested

- **Sonarr.** Its source has the same steps and the same kind of refusal, so the same is expected.
  Its recycle bin is a setting of its own.
- Whether the download leaves the queue after the import by hand.
- An import that fails after the old file was moved, a failed download, a second download that Sonarr
  starts by itself, and a torrent that keeps seeding. What is known about these comes from the source.

## What follows for the implementation

- The refusal is recognised by its beginning, "Not a Custom Format upgrade for existing"; the scores
  behind it vary. For a lower quality rank the source has "Not an upgrade for existing" and "Not a
  quality upgrade", which this test didn't show. `NOT_BETTER` in `lib/media/downloadFollow.ts` covers all.
- A replacement may also be imported without help. That is a success, not something to repeat: look at
  the file and the history before importing by hand.
- A recycle bin is a safety net, not a requirement. Read the setting of the service that is asked, Radarr
  or Sonarr; without a bin, or when the setting can't be read, the person confirms that the old file
  can't be brought back.
- Whatever isn't in the table above, above all in Sonarr, stops and asks a person when it looks
  different from what is expected.
