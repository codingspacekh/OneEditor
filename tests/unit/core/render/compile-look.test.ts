import { describe, expect, it } from 'vitest';
import {
  createImageClip,
  createMediaAsset,
  createProject,
  createVideoClip,
} from '../../../../src/core/model/factory.ts';
import { EditError } from '../../../../src/core/model/errors.ts';
import { setItemDuration, trimVideo } from '../../../../src/core/model/timeline.ts';
import type { MainItem, MediaAsset, Project } from '../../../../src/core/model/types.ts';
import { compileProject } from '../../../../src/core/render/compile.ts';

const lake = createMediaAsset({
  id: 'lake',
  kind: 'video',
  path: 'Lake.mp4',
  duration: 20,
  hasAudio: true,
});
const photo = createMediaAsset({ id: 'photo', kind: 'image', path: 'Eagle.jpg', hasAudio: false });
const options = { mediaPath: (a: MediaAsset) => `/media/${a.path}` };
const project = (main: MainItem[]): Project => {
  const p = createProject({ name: 'Look' });
  return { ...p, media: [lake, photo], timeline: { ...p.timeline, main } };
};
const graph = (p: Project) => {
  const { args } = compileProject(p, options);
  return args[args.indexOf('-filter_complex') + 1]!;
};
const clip = (id: string, from: number, to: number) =>
  trimVideo(createVideoClip(lake, { id }), { in: from, out: to }, lake);
const still = (id: string, seconds: number) =>
  setItemDuration(createImageClip(photo, { id }), seconds);

describe('V7 fades in the export', () => {
  it('fades the picture from black and to white, and the sound with it', () => {
    const g = graph(project([{ ...clip('v', 0, 10), fade: { in: 1, out: 2, colour: 'white' } }]));
    expect(g).toContain('trim=duration=10[p0];');
    expect(g).toContain('[p0]fade=t=in:st=0:d=1:color=white,fade=t=out:st=8:d=2:color=white[v0]');
    expect(g).toContain('atrim=duration=10,afade=t=in:st=0:d=1,afade=t=out:st=8:d=2[a0]');
  });

  it('a clip without a look compiles exactly as before', () => {
    expect(graph(project([clip('v', 0, 10)]))).toContain('trim=duration=10[v0]');
  });
});

describe('V15 filters in the export', () => {
  it('applies the clip’s filters in order after fitting it to the frame', () => {
    const g = graph(
      project([
        {
          ...still('s', 5),
          effects: [
            { effectId: 'video.blackwhite', params: {} },
            { effectId: 'video.blur', params: { radius: 8 } },
          ],
        },
      ]),
    );
    expect(g).toContain('trim=duration=5[p0];[p0]hue=s=0,boxblur=8:1[v0]');
  });

  it('explains an effect this version does not have', () => {
    expect(() =>
      graph(project([{ ...still('s', 5), effects: [{ effectId: 'video.nope', params: {} }] }])),
    ).toThrow(EditError);
  });
});

describe('V8 pan and zoom in the export', () => {
  it('zooms from 100 % to 150 % at the centre between 5 s and the end of an 8 s clip', () => {
    const g = graph(
      project([
        {
          ...clip('v', 0, 8),
          panZoom: {
            from: { zoom: 1, x: 0.5, y: 0.5 },
            to: { zoom: 1.5, x: 0.5, y: 0.5 },
            start: 5,
          },
        },
      ]),
    );
    const p = 'min(max((on/30-5)/3,0),1)';
    expect(g).toContain(
      `[p0]zoompan=z='1+0.5*${p}':x='max(0,min(iw-iw/zoom,(0.5+0*${p})*iw-iw/zoom/2))':y='max(0,min(ih-ih/zoom,(0.5+0*${p})*ih-ih/zoom/2))':d=1:s=1920x1080:fps=30[v0]`,
    );
  });
});

describe('V9 transitions in the export', () => {
  it('Book B Task 11g: a 2 s dissolve joins two clips with xfade and acrossfade; 6.7 s in all', () => {
    const p = project([
      clip('n1', 0, 4.2),
      { ...clip('n2', 8, 12.5), transitionIn: { effectId: 'transition.dissolve', duration: 2 } },
    ]);
    const g = graph(p);
    expect(g).toContain('[v0][v1]xfade=transition=fade:duration=2:offset=2.2[vout]');
    expect(g).toContain('[a0][a1]acrossfade=d=2[aout]');
    expect(g).not.toContain('concat');
    expect(compileProject(p, options).duration).toBeCloseTo(6.7, 10);
  });

  it('mixes plain cuts and transitions in one chain', () => {
    const g = graph(
      project([
        still('a', 3),
        still('b', 3),
        { ...still('c', 3), transitionIn: { effectId: 'transition.fadeblack', duration: 1 } },
      ]),
    );
    expect(g).toContain('[v0][v1]concat=n=2:v=1:a=0[c1];[c1]settb=1/30[x1]');
    expect(g).toContain('[x1][v2]xfade=transition=fadeblack:duration=1:offset=5[vout]');
  });

  it('squeeze sideways is made by turning both clips and squeezing, as one build of FFmpeg cannot squeeze sideways (CI, Windows)', () => {
    const g = graph(
      project([
        still('a', 3),
        { ...still('b', 3), transitionIn: { effectId: 'transition.squeezeside', duration: 1 } },
      ]),
    );
    expect(g).toContain(
      '[v0]transpose=1[ta1];[v1]transpose=1[tb1];[ta1][tb1]xfade=transition=squeezeh:duration=1:offset=2,transpose=2[vout]',
    );
    expect(g).not.toContain('squeezev');
  });
});

describe('V10 one frame for a snapshot', () => {
  const p = () =>
    project([
      clip('a', 0, 10),
      { ...still('s', 5), effects: [{ effectId: 'video.sepia', params: {} }] },
    ]);

  /** The stretch of the finished video a snapshot keeps: [start, end) in seconds. */
  const kept = (frameAt: number) => {
    const args = compileProject(p(), { ...options, frameAt }).args.join(' ');
    const m = /\[vout\]trim=start=([\d.]+):end=([\d.]+)\[snap\]/.exec(args)!;
    return [Number(m[1]), Number(m[2])];
  };

  it('renders the frame at the time asked, with no sound and no video encoder', () => {
    const plan = compileProject(p(), { ...options, frameAt: 12.5 });
    // A short stretch of the video up to the time is kept and its last frame written.
    expect(plan.args.slice(-7)).toEqual([
      '-map',
      '[snap]',
      '-fps_mode',
      'passthrough',
      '-update',
      '1',
      '-an',
    ]);
    expect(plan.args).not.toContain('-frames:v');
    expect(plan.args).not.toContain('-c:v');
    expect(plan.hasAudio).toBe(false);
    expect(plan.args.join(' ')).toContain('colorchannelmixer'); // the look is in the frame
  });

  it('the frame written is the first at or after the time, or the last picture there is', () => {
    // M17 exam trial and 9626/02 M/J/18: a seek to a frame the finished video did not have (its
    // clips round their own frame counts) left FFmpeg nothing to write. The kept stretch ends one
    // frame after the time, so its last frame is the one at or after it when there is one, and
    // the video's last picture when there is not.
    const [start, end] = kept(14.99);
    expect(start).toBeCloseTo(14.74, 5);
    expect(end).toBeCloseTo(14.99 + 1 / 30, 5);
    expect(kept(12.5)[0]).toBeCloseTo(12.25, 5);
    expect(kept(0)[0]).toBe(0);
    expect(kept(0)[1]).toBeCloseTo(1 / 30, 5);
  });

  it('explains a time outside the video', () => {
    expect(() => compileProject(p(), { ...options, frameAt: 15 })).toThrow(
      /playhead onto the video/i,
    );
  });
});

describe('V19 turning and flipping in the export', () => {
  it('V19: turns a clip a quarter before fitting it to the frame (its width and height swap)', () => {
    const g = graph(project([{ ...clip('v', 0, 4), turn: 90 }]));
    expect(g).toContain('[0:v]setpts=PTS-STARTPTS,transpose=clock,scale=1920:1080');
  });

  it('V19: flips a picture before fitting it, and keeps its other looks after', () => {
    const g = graph(
      project([
        {
          ...still('s', 5),
          turn: 270,
          flipH: true,
          effects: [{ effectId: 'video.blackwhite', params: {} }],
        },
      ]),
    );
    expect(g).toContain('[0:v]transpose=cclock,hflip,scale=1920:1080');
    expect(g).toContain('[p0]hue=s=0[v0]');
  });

  it('V19: a clip that is not turned compiles exactly as before', () => {
    expect(graph(project([clip('v', 0, 4)]))).toContain('[0:v]setpts=PTS-STARTPTS,scale=');
  });
});
