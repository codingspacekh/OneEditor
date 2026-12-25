// SUGGESTIONS 46, 49–51, 80, 83, 85, 86 in the export's FFmpeg graph.
import { describe, expect, it } from 'vitest';
import {
  createAudioItem,
  createMediaAsset,
  createProject,
  createVideoClip,
} from '../../../../src/core/model/factory.ts';
import { createOverlayItem, createSoundWave } from '../../../../src/core/model/overlay.ts';
import { setSpeedRamp, setVideoSpeed } from '../../../../src/core/model/timeline.ts';
import type { MainItem, MediaAsset, Project, VideoClip } from '../../../../src/core/model/types.ts';
import {
  compileProject,
  projectHasSound,
  type RenderOptions,
} from '../../../../src/core/render/compile.ts';

const lake = createMediaAsset({
  id: 'lake',
  kind: 'video',
  path: 'Lake.mp4',
  duration: 20,
  hasAudio: true,
});
const music = createMediaAsset({
  id: 'music',
  kind: 'audio',
  path: 'Music.mp3',
  duration: 45,
  hasAudio: true,
});
const voice = createMediaAsset({
  id: 'voice',
  kind: 'audio',
  path: 'Voice.wav',
  duration: 4,
  hasAudio: true,
});
const logo = createMediaAsset({ id: 'logo', kind: 'image', path: 'Logo.png' });
const options: RenderOptions = { mediaPath: (a: MediaAsset) => `/media/${a.path}` };
const project = (main: MainItem[], change: Partial<Project['timeline']> = {}): Project => {
  const p = createProject({ name: 'Gaps' });
  return {
    ...p,
    media: [lake, music, voice, logo],
    timeline: { ...p.timeline, main, ...change },
  };
};
const clip = (change: Partial<VideoClip> = {}): VideoClip => ({
  ...createVideoClip(lake, { id: 'c' }),
  ...change,
});
const graph = (p: Project, o: RenderOptions = options) => {
  const { args } = compileProject(p, o);
  return args[args.indexOf('-filter_complex') + 1]!;
};
const chain = (p: Project, label: string, o: RenderOptions = options) =>
  graph(p, o)
    .split(';')
    .find((f) => f.endsWith(label))!;

describe('SG85 and SG51 speed in the export', () => {
  it('SG85: a silent clip at 16× is sped up and has no sound of its own', () => {
    const fast = setVideoSpeed(clip({ muted: true }), 16, true);
    expect(chain(project([fast]), '[v0]')).toContain('setpts=(PTS-STARTPTS)/16,');
    expect(projectHasSound(project([fast]))).toBe(false);
  });

  it('SG51: a ramp from 1× to 3× times each frame by the ramp (the inverse of its source time)', () => {
    const r = setSpeedRamp(clip({ in: 0, out: 10 }), { from: 1, to: 3 });
    // D = 5 s, k = (3 − 1) / 5: t(s) = (√(1 + 2·k·s) − 1) / k.
    expect(chain(project([r]), '[v0]')).toContain(
      "setpts='(sqrt(1+2*0.4*(PTS-STARTPTS)*TB)-1)/0.4/TB',",
    );
    expect(chain(project([r]), '[v0]')).toContain('trim=duration=5[v0]');
  });

  it('SG51: the clip’s own sound is not heard during a ramp (silence instead)', () => {
    const r = setSpeedRamp(clip({ in: 0, out: 10 }), { from: 1, to: 3 });
    const withMusic = project([r], { audio: [[createAudioItem(music, 0, { id: 'm' })], []] });
    expect(chain(withMusic, '[a0]')).toBe('anullsrc=r=48000:cl=stereo,atrim=duration=5[a0]');
    expect(projectHasSound(project([r]))).toBe(false);
  });
});

describe('SG46 music lowered under the clips’ own sound', () => {
  const tune = { ...createAudioItem(music, 0, { id: 'm' }), duck: true };
  const speech = createAudioItem(voice, 12, { id: 'vo' });

  it('SG46: lowered while a clip with sound plays (an interview)', () => {
    const p = project([clip({ in: 0, out: 10 }), clip({ id: 'd', in: 0, out: 6, muted: true })], {
      audio: [[{ ...tune, duckUnder: 'clips' }], [speech]],
    });
    expect(chain(p, '[m0]')).toContain("volume=-6dB:enable='between(t,0,10)'");
  });

  it('SG46: both: under the clips’ sound and the voiceover', () => {
    const p = project([clip({ in: 0, out: 10 })], {
      audio: [[{ ...tune, duckUnder: 'both' }], [{ ...speech, start: 5 }]],
    });
    expect(chain(p, '[m0]')).toContain("volume=-6dB:enable='between(t,0,10)+between(t,5,9)'");
  });

  it('SG46: absent: only under the voiceover, as before', () => {
    const p = project([clip({ in: 0, out: 10 })], { audio: [[tune], [{ ...speech, start: 5 }]] });
    expect(chain(p, '[m0]')).toContain("volume=-6dB:enable='between(t,5,9)'");
  });
});

describe('SG80 Crop to fill with pan & zoom over the whole picture', () => {
  const tall = (p: Project): Project => ({
    ...p,
    settings: { ...p.settings, aspect: 'custom', width: 720, height: 1280, fit: 'crop' },
  });
  const sizes: RenderOptions = { ...options, mediaSize: () => ({ width: 1920, height: 1080 }) };
  const panned = clip({
    in: 0,
    out: 4,
    panZoom: { from: { zoom: 1, x: 0.72, y: 0.5 }, to: { zoom: 1, x: 0.72, y: 0.5 } },
  });

  it('SG80: the clip is not cut to the middle first: the view is cut from the whole picture', () => {
    const g = graph(tall(project([panned])), sizes);
    // 1920 × 1080 covering 720 × 1280 is 2276 × 1280: kept whole, panned, then cut to 720 × 1280.
    expect(chain(tall(project([panned])), '[p0]', sizes)).toContain(
      'scale=2276:1280,setsar=1,fps=30,format=yuv420p,',
    );
    expect(g).toContain(':s=2276x1280:fps=30,crop=720:1280:x=');
  });

  it('SG80: without the picture’s size (or without pan & zoom) it is cropped as before', () => {
    expect(chain(tall(project([panned])), '[p0]')).toContain(
      'force_original_aspect_ratio=increase,crop=720:1280',
    );
    expect(chain(tall(project([clip({ in: 0, out: 4 })])), '[v0]', sizes)).toContain(
      'force_original_aspect_ratio=increase,crop=720:1280',
    );
  });
});

describe('SG49, SG83 and SG86 over the video', () => {
  it('SG83 and SG49: moved across and down, sliding in: the overlay’s x and y follow t', () => {
    const item = {
      ...createOverlayItem(logo, 1, { id: 'o', duration: 3 }),
      right: 10,
      entrance: 'slide-left' as const,
    };
    const g = graph(project([clip({ in: 0, out: 5 })], { overlay: [item] }));
    expect(g).toMatch(/overlay=x='[^']*main_w\*0\.1[^']*clip\(\(t-1\)\/1,0,1\)[^']*'/);
  });

  it('SG49: a growing picture is scaled every frame', () => {
    const item = {
      ...createOverlayItem(logo, 1, { id: 'o', duration: 3 }),
      entrance: 'grow' as const,
    };
    expect(graph(project([clip({ in: 0, out: 5 })], { overlay: [item] }))).toContain(':eval=frame');
  });

  it('SG86: a sound wave of the voiceover is drawn from the voiceover’s own sound', () => {
    const wave = createSoundWave(0, 5, 1, { id: 'w' });
    const p = project([clip({ in: 0, out: 5 })], {
      audio: [[], [createAudioItem(voice, 1, { id: 'vo' })]],
      overlay: [wave],
    });
    const g = graph(p);
    // The voiceover is used twice: in the mix and for the wave.
    expect(g).toMatch(/adelay=48000S:all=1\[mm0\];\[mm0\]asplit=2\[m0\]\[w0_0\]/);
    expect(g).toContain(
      '[w0_0]showwaves=s=1152x288:mode=cline:rate=30:colors=0xffffff:draw=full,format=rgba',
    );
    expect(g).toMatch(
      /\[vjoin\]\[ov0\]overlay=x='[^']*':y='[^']*':eof_action=pass:enable='between\(t,0,5\)'/,
    );
  });

  it('SG86: a wave of a track with no sound, or in a snapshot, is left out', () => {
    const p = project([clip({ in: 0, out: 5, muted: true })], {
      overlay: [createSoundWave(0, 5, 0, { id: 'w' })],
    });
    expect(graph(p)).not.toContain('showwaves');
    const snap = compileProject(
      project([clip({ in: 0, out: 5 })], {
        audio: [[], [createAudioItem(voice, 1, { id: 'vo' })]],
        overlay: [createSoundWave(0, 5, 1, { id: 'w' })],
      }),
      { ...options, frameAt: 2 },
    );
    expect(snap.args.join(' ')).not.toContain('showwaves');
  });
});
