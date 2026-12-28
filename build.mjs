// Turns photos-original/<date> <title>/ into the static site in site/. Run: node build.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = 'photos-original';
const PHOTOS = 'site/photos';
const IMAGE = /\.(jpe?g|png|webp|heic|heif|avif|tiff?)$/i;
const VIDEO = /\.(mp4|mov|webm)$/i;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const slugify = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

export function parseFolder(name) {
  const m = name.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?\s+(\S.*)$/);
  const [, year, month, day, title] = m ?? [];
  const date = new Date(`${year}-${month ?? '01'}-${day ?? '01'}T00:00:00Z`);
  // The getUTCDate check rejects days like 31 February, which Date rolls over.
  if (!m || isNaN(date) || date.getUTCDate() !== Number(day ?? 1)) {
    throw new Error(`Folder "${name}" must start with a real date, like "2018-04 ROV regional finals"`);
  }
  return {
    title, year, slug: slugify(name),
    sort: [year, month, day].filter(Boolean).join('-'),
    date: [day && Number(day), month && MONTHS[month - 1], year].filter(Boolean).join(' '),
  };
}

// "Name: value" lines, a blank line, then the story in paragraphs.
export function parseEvent(text) {
  const [head, ...story] = text.replace(/\r/g, '').trim().split(/\n\s*\n/);
  const fields = {};
  for (const line of head.split('\n')) {
    const m = line.match(/^([^:]+):\s*(.*)$/);
    if (!m) throw new Error(`event.md: expected "Name: value" before the first blank line, got "${line}"`);
    fields[slugify(m[1])] = m[2].trim();
  }
  return { fields, story: story.map((p) => p.trim()) };
}

function convert(source, output, command, args) {
  const { mtime } = statSync(source);
  if (existsSync(output) && Math.abs(statSync(output).mtimeMs - mtime.getTime()) < 1000) return;
  execFileSync(command, args, { stdio: 'pipe' });
  utimesSync(output, mtime, mtime);
}

// keep=none drops EXIF, including GPS location.
const compress = (source, output, size) => convert(source, output, 'vipsthumbnail', [source, '--size', `${size}x${size}>`, '--output-profile', 'srgb', '--path', `${join(process.cwd(), output)}[Q=82,keep=none]`]);

// -map_metadata -1 drops the location phones save in videos.
function compressVideo(source, output) {
  const scale = "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2";
  convert(source, `${output}.mp4`, 'ffmpeg', ['-y', '-i', source, '-map_metadata', '-1', '-vf', scale, '-c:v', 'libx264', '-crf', '26', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', `${output}.mp4`]);
  // thumbnail picks a typical frame; some videos open on a black one.
  convert(source, `${output}.jpg`, 'ffmpeg', ['-y', '-i', `${output}.mp4`, '-vf', 'thumbnail', '-frames:v', '1', '-q:v', '4', `${output}.jpg`]);
}

function loadEvent(folder) {
  const event = parseFolder(folder);
  const dir = join(SOURCE, folder);
  const out = join(PHOTOS, event.slug);
  if (!existsSync(join(dir, 'event.md'))) throw new Error(`"${folder}" has no event.md`);
  const { fields, story } = parseEvent(readFileSync(join(dir, 'event.md'), 'utf8'));
  if (fields.video && !/^https:\/\//.test(fields.video)) throw new Error(`${folder}: Video must be an https:// link`);
  if (!story.length) console.warn(`! ${folder}: no description yet`);

  mkdirSync(out, { recursive: true });
  const sources = new Set();
  for (const file of readdirSync(dir)) {
    if (file === 'event.md' || file.startsWith('.')) continue;
    if (!IMAGE.test(file) && !VIDEO.test(file)) { console.warn(`! ${folder}/${file}: not a photo or video, skipped`); continue; }
    const name = slugify(file);
    if (sources.has(name)) throw new Error(`${folder}: two files are both named like "${file}", rename one`);
    sources.add(name);
    if (VIDEO.test(file)) { compressVideo(join(dir, file), join(out, name)); continue; }
    compress(join(dir, file), join(out, `${name}.webp`), 2000);
    compress(join(dir, file), join(out, `${name}.thumb.webp`), 900);
  }

  // List the web copies, not the originals, so the site still builds on a computer without them.
  const published = readdirSync(out).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const names = published.filter((f) => f.endsWith('.webp') && !f.endsWith('.thumb.webp')).map((f) => f.slice(0, -5));
  const clips = published.filter((f) => f.endsWith('.mp4')).map((f) => f.slice(0, -4));
  const missing = [...names, ...clips].filter((n) => !sources.has(n));
  if (missing.length) console.warn(`! ${folder}: still published but no original here: ${missing.join(', ')}. To unpublish, delete them from ${out}`);
  const size = (file, axis) => Number(execFileSync('vipsheader', ['-f', axis, join(out, file)], { stdio: 'pipe' }));
  const urlOf = (name) => `photos/${encodeURIComponent(event.slug)}/${encodeURIComponent(name)}`;
  const videos = clips.map((name) => ({ url: urlOf(name), width: size(`${name}.jpg`, 'width'), height: size(`${name}.jpg`, 'height'), caption: fields[name] ?? '' }));
  const photos = names.map((name, i) => {
    const url = urlOf(name);
    return { full: `${url}.webp`, thumb: `${url}.thumb.webp`, width: size(`${name}.thumb.webp`, 'width'), height: size(`${name}.thumb.webp`, 'height'), caption: fields[name] ?? '', alt: fields[name] || `${event.title}, photo ${i + 1} of ${names.length}` };
  });
  return { ...event, date: fields.dates || event.date, place: fields.place, result: fields.result, video: fields.video, story, photos, videos };
}

const img = (p) => `<img src="${p.thumb}" width="${p.width}" height="${p.height}" loading="lazy" alt="${esc(p.alt)}">`;

const item = (m, media) => `<li style="--ratio:${(m.width / m.height).toFixed(4)}">${media}${m.caption ? `<p>${esc(m.caption)}</p>` : ''}</li>`;

const renderEvent = (e) => `
        <details class="event" id="${esc(e.slug)}">
          <summary>
            <span class="event-date">${esc(e.date)}</span>
            <span class="event-title"><h3>${esc(e.title)}</h3>${e.result ? `<span class="event-result">${esc(e.result)}</span>` : ''}</span>
            <span class="event-cover">${e.photos[0] ? img({ ...e.photos[0], alt: '' }) : ''}</span>
            <span class="event-toggle" aria-hidden="true"></span>
          </summary>
          <div class="event-body">
            <div class="event-story">
              ${e.place ? `<p class="event-place">${esc(e.place)}</p>` : ''}
              ${e.story.map((p) => `<p>${esc(p)}</p>`).join('\n              ')}
              ${e.video ? `<p><a href="${esc(e.video)}">Watch the university’s video of ${esc(e.title)}</a></p>` : ''}
            </div>
            ${e.photos.length || e.videos.length ? `<ul class="photos">
              ${[
                ...e.photos.map((p) => item(p, `<a href="${p.full}" data-caption="${esc(p.caption)}">${img(p)}</a>`)),
                ...e.videos.map((v) => item(v, `<video src="${v.url}.mp4" poster="${v.url}.jpg" width="${v.width}" height="${v.height}" controls playsinline preload="none" aria-label="${esc(v.caption || `${e.title}, video`)}"></video>`)),
              ].join('\n              ')}
            </ul>` : ''}
          </div>
        </details>`;

function render(events) {
  const years = [...new Set(events.map((e) => e.year))];
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Our history | AUI Robotics Club</title>
  <meta name="description" content="AUI Robotics Club events in order, with photos, from our first ROV to today.">
  <link rel="canonical" href="https://history.auirobotics.com/">
  <meta property="og:title" content="Our history | AUI Robotics Club">
  <meta property="og:description" content="AUI Robotics Club events in order, with photos, from our first ROV to today.">
  <meta property="og:url" content="https://history.auirobotics.com/">
  <meta property="og:image" content="https://history.auirobotics.com/brand/og-image.jpg">
  <link rel="icon" type="image/png" href="brand/aui-icon.png">
  <link rel="stylesheet" href="style.css">
  <script src="app.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#timeline">Skip to the timeline</a>
  <header class="masthead">
    <a class="logo" href="https://auirobotics.com/"><img src="brand/aui-logo-white.png" width="180" alt="AUI Robotics Club home"></a>
    <h1>From our first ROV to&nbsp;today.</h1>
    <p>Our events, newest first. Open one to see how it went.</p>
  </header>
  <nav class="years" aria-label="Jump to a year">${years.map((y) => `<a href="#y${y}">${y}</a>`).join('')}</nav>
  <main id="timeline">
    ${years.map((y) => `<section class="year" id="y${y}">
      <h2>${y}</h2>
      <div>${events.filter((e) => e.year === y).map(renderEvent).join('')}
      </div>
    </section>`).join('\n    ')}
  </main>
  <footer><p>Build. Break. Repeat.</p><a href="https://auirobotics.com/">auirobotics.com</a></footer>
  <dialog id="viewer" aria-label="Photo viewer">
    <img alt="">
    <p></p>
    <div><button type="button" data-step="-1">Previous</button><button type="button" data-step="1">Next</button><button type="button" data-close>Close</button></div>
  </dialog>
</body>
</html>
`;
}

if (import.meta.main) {
  process.chdir(import.meta.dirname);
  const folders = readdirSync(SOURCE, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  const events = folders.map(loadEvent).sort((a, b) => b.sort.localeCompare(a.sort) || a.title.localeCompare(b.title));
  const slugs = events.map((e) => e.slug);
  for (const old of readdirSync(PHOTOS)) if (!slugs.includes(old)) console.warn(`! ${PHOTOS}/${old} belongs to no event but would still be published. Delete it if the event was renamed or removed`);
  writeFileSync('site/index.html', render(events));
  console.log(`Built ${events.length} events, ${events.reduce((n, e) => n + e.photos.length, 0)} photos, ${events.reduce((n, e) => n + e.videos.length, 0)} videos`);
}
