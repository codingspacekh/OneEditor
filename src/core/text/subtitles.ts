// SG45: subtitle files. SubRip (.srt) and WebVTT (.vtt) are what video sites take and give:
// numbered (SRT) or headed (VTT) blocks of a time range and the words, separated by blank lines.
// Pure: text in, text out.
import { EditError } from '../model/errors.ts';
import type { Seconds } from '../model/time.ts';

export interface SubtitleCue {
  start: Seconds;
  end: Seconds;
  text: string;
}

export type SubtitleFormat = 'srt' | 'vtt';

/** hh:mm:ss,mmm or (VTT) mm:ss.mmm; the hours are optional. */
const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/;
const RANGE = new RegExp(`^\\s*${TIME.source}\\s*-->\\s*${TIME.source}`);

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': '\u00a0',
  '&quot;': '"',
  '&#39;': "'",
};

function seconds(h: string | undefined, m: string, s: string, ms: string): Seconds {
  const total =
    Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, '0')) / 1000;
  return Math.round(total * 1000) / 1000;
}

/** The words of a cue: tags such as <i> or <v Ana> left out, &amp; and the like made plain. */
function plain(line: string): string {
  return line
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|nbsp|quot|#39);/g, (e) => ENTITIES[e] ?? e)
    .trim();
}

/** The cues of an SRT or VTT file, in the file's order. */
export function parseSubtitles(text: string): SubtitleCue[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const cues: SubtitleCue[] = [];
  for (let i = 0; i < lines.length; i++) {
    const range = RANGE.exec(lines[i]!);
    if (!range) continue;
    const [, h1, m1, s1, ms1, h2, m2, s2, ms2] = range;
    const words: string[] = [];
    for (i++; i < lines.length && lines[i]!.trim() !== ''; i++) {
      const line = plain(lines[i]!);
      if (line) words.push(line);
    }
    const start = seconds(h1, m1!, s1!, ms1!);
    const end = seconds(h2, m2!, s2!, ms2!);
    if (end > start && words.length) cues.push({ start, end, text: words.join('\n') });
  }
  if (!cues.length) {
    throw new EditError(
      'No subtitles were found in this file. Choose an SRT or VTT subtitle file.',
    );
  }
  return cues;
}

function stamp(time: Seconds, separator: ',' | '.'): string {
  const ms = Math.max(0, Math.round(time * 1000));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor(ms / 60_000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${two(h)}:${two(m)}:${two(s)}${separator}${String(ms % 1000).padStart(3, '0')}`;
}

/** A subtitle file of the cues, in time order (a blank line inside the words is left out). */
export function formatSubtitles(cues: readonly SubtitleCue[], format: SubtitleFormat): string {
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  const words = (text: string) =>
    text
      .split(/\r\n|\r|\n/)
      .filter((l) => l.trim() !== '')
      .join(format === 'srt' ? '\r\n' : '\n');
  if (format === 'srt') {
    return sorted
      .map(
        (c, i) =>
          `${i + 1}\r\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\r\n${words(c.text)}\r\n`,
      )
      .join('\r\n');
  }
  return `WEBVTT\n\n${sorted
    .map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${words(c.text)}\n`)
    .join('\n')}`;
}

/** SRT unless the file name ends in .vtt. */
export function subtitleFormat(path: string): SubtitleFormat {
  return /\.vtt$/i.test(path) ? 'vtt' : 'srt';
}
