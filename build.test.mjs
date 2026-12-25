import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEvent, parseFolder, slugify } from './build.mjs';

test('folder names give date, title and order', () => {
  assert.equal(parseFolder('2018-04 ROV finals').date, 'April 2018');
  assert.equal(parseFolder('2022-11-17 TAIPAN').date, '17 November 2022');
  assert.equal(parseFolder('2020 VEX U').date, '2020');
  for (const bad of ['ROV finals', '2018-13 ROV', '2023-02-31 ROV', '2018-04']) assert.throws(() => parseFolder(bad));
});

test('event.md gives fields, captions and story', () => {
  const { fields, story } = parseEvent('Place: Zagreb\r\nIMG_1.jpg: The team: day 1\r\n\r\nOne.\r\n\r\nTwo.');
  assert.equal(fields.place, 'Zagreb');
  assert.equal(fields[slugify('IMG_1.jpg')], 'The team: day 1');
  assert.deepEqual(story, ['One.', 'Two.']);
  assert.throws(() => parseEvent('Just a story with no fields'));
});
