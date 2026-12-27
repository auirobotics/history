# history.auirobotics.com

Every club event, newest first, with its photos.

## Add an event

1. Make a folder in `photos-original/` named with the date and title: `2018-04 ROV regional finals`. The date can be a year, a month or a day.
2. Put the photos in it. They show in file name order, and the first is the cover. Short videos work too and show after the photos.
3. Add an `event.md`. Every line before the blank line is optional, but keep at least one:

   ```
   Place: Alexandria, Egypt
   Dates: 12 to 14 April 2018
   Result: 1st place
   Video: https://www.instagram.com/p/... (the university's video)
   booth.jpg: Caption for that photo

   How it went. Leave a blank line between paragraphs.
   ```

4. Run `node build.mjs` (needs Node 24+, libvips and ffmpeg), then commit and push. Netlify publishes `site/` by itself.

## Remove a photo or video

Delete it from `photos-original/` **and** both copies in `site/photos/`, then build again. The build lists anything still published without an original.

Originals are not in git, so back them up somewhere else.

Tests: `node --test`
