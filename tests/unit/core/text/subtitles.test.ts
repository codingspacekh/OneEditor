// SG45: subtitles loaded from and saved to SRT and WebVTT files (YouTube takes either).
import { describe, expect, it } from 'vitest';
import { EditError } from '../../../../src/core/model/errors.ts';
import {
  formatSubtitles,
  parseSubtitles,
  subtitleFormat,
} from '../../../../src/core/text/subtitles.ts';

const SRT = `1
00:00:01,000 --> 00:00:03,500
Welcome to <i>Kenya</i>.

2
00:00:04,250 --> 00:00:07,000
The Maasai Mara
in the dry season.
`;

describe('SG45 subtitle files', () => {
  it('SG45: reads an SRT file: times to 0.001 s, lines kept, simple tags left out', () => {
    expect(parseSubtitles(SRT)).toEqual([
      { start: 1, end: 3.5, text: 'Welcome to Kenya.' },
      { start: 4.25, end: 7, text: 'The Maasai Mara\nin the dry season.' },
    ]);
  });

  it('SG45: reads Windows line ends, a byte order mark and a WebVTT file with cue settings', () => {
    const vtt =
      '\uFEFFWEBVTT\r\n\r\nNOTE made by hand\r\n\r\nintro\r\n00:01.000 --> 00:03.500 align:start position:10%\r\nWelcome\r\n\r\n01:02:03.040 --> 01:02:05.000\r\n<v Ana>Hello</v> &amp; bye\r\n';
    expect(parseSubtitles(vtt)).toEqual([
      { start: 1, end: 3.5, text: 'Welcome' },
      { start: 3723.04, end: 3725, text: 'Hello & bye' },
    ]);
  });

  it('SG45: a file with no subtitles in it says so', () => {
    expect(() => parseSubtitles('hello\nworld')).toThrow(EditError);
    expect(() => parseSubtitles('hello\nworld')).toThrow(
      'No subtitles were found in this file. Choose an SRT or VTT subtitle file.',
    );
  });

  it('SG45: writes SRT (numbered, commas) and WebVTT (header, points), in time order', () => {
    const cues = [
      { start: 4.25, end: 7, text: 'The Maasai Mara\nin the dry season.' },
      { start: 1, end: 3.5, text: 'Welcome to Kenya.' },
    ];
    expect(formatSubtitles(cues, 'srt')).toBe(
      '1\r\n00:00:01,000 --> 00:00:03,500\r\nWelcome to Kenya.\r\n\r\n2\r\n00:00:04,250 --> 00:00:07,000\r\nThe Maasai Mara\r\nin the dry season.\r\n',
    );
    expect(formatSubtitles(cues, 'vtt')).toBe(
      'WEBVTT\n\n00:00:01.000 --> 00:00:03.500\nWelcome to Kenya.\n\n00:00:04.250 --> 00:00:07.000\nThe Maasai Mara\nin the dry season.\n',
    );
  });

  it('SG45: what it writes reads back the same; blank lines inside words do not split a cue', () => {
    const cues = [{ start: 3723.04, end: 3725.5, text: 'One\n\nTwo' }];
    for (const format of ['srt', 'vtt'] as const) {
      expect(parseSubtitles(formatSubtitles(cues, format))).toEqual([
        { start: 3723.04, end: 3725.5, text: 'One\nTwo' },
      ]);
    }
  });

  it('SG45: the format follows the file name', () => {
    expect(subtitleFormat('/films/Kenya.SRT')).toBe('srt');
    expect(subtitleFormat('C:\\films\\Kenya.vtt')).toBe('vtt');
    expect(subtitleFormat('Kenya')).toBe('srt');
  });
});
