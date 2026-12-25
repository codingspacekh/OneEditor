// SUGGESTIONS 46–51, 83, 86 and 87 and P1: the new settings are saved and opened again, are left
// out while unused (so older versions open the project as before), and damaged ones are refused.
import { describe, expect, it } from 'vitest';
import { ProjectFileError } from '../../../../src/core/model/errors.ts';
import {
  createAudioItem,
  createMediaAsset,
  createProject,
  createTextItem,
  createVideoClip,
} from '../../../../src/core/model/factory.ts';
import { createOverlayItem, createSoundWave } from '../../../../src/core/model/overlay.ts';
import { setSpeedRamp } from '../../../../src/core/model/timeline.ts';
import type { Project } from '../../../../src/core/model/types.ts';
import { deserializeProject, serializeProject } from '../../../../src/core/project/serialize.ts';

const lake = createMediaAsset({ id: 'lake', kind: 'video', path: 'Lake.mp4', duration: 20 });
const logo = createMediaAsset({ id: 'logo', kind: 'image', path: 'Logo.png' });
const music = createMediaAsset({ id: 'music', kind: 'audio', path: 'Music.mp3', duration: 30 });

function everything(): Project {
  const p = createProject({ name: 'Gaps' });
  const caption = createTextItem('caption', 'Dr Ana Ruiz', 1, { id: 't' });
  return {
    ...p,
    media: [lake, logo, music],
    timeline: {
      ...p.timeline,
      main: [setSpeedRamp(createVideoClip(lake, { id: 'v' }), { from: 1, to: 3 })],
      text: [{ ...caption, group: 'g', style: { ...caption.style, right: 12 } }],
      audio: [[{ ...createAudioItem(music, 0, { id: 'm' }), duck: true, duckUnder: 'both' }], []],
      overlay: [
        {
          ...createOverlayItem(logo, 1, { id: 'o', duration: 5 }),
          right: 10,
          down: -4,
          entrance: 'slide-left',
          exit: 'grow',
          moveSeconds: 0.5,
          group: 'g',
        },
        { ...createSoundWave(0, 5, 0, { id: 'w' }), above: true },
      ],
    },
  };
}

describe('SG46–SG87 saving the new settings (P1)', () => {
  it('saved and opened again exactly', () => {
    const p = everything();
    expect(deserializeProject(serializeProject(p))).toEqual(p);
  });

  it('a project without them has none of their names in its file', () => {
    const text = serializeProject(createProject({ name: 'Plain' }));
    for (const key of ['ramp', 'duckUnder', 'right', 'entrance', 'moveSeconds', 'group', 'wave']) {
      expect(text).not.toContain(key);
    }
  });

  it('a damaged setting is refused', () => {
    // A project file read as plain JSON, to damage one value.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bad = (change: (doc: any) => void) => {
      const doc = JSON.parse(serializeProject(everything()));
      change(doc);
      return () => deserializeProject(JSON.stringify(doc));
    };
    expect(bad((d) => (d.timeline.main[0].ramp = { from: 'fast' }))).toThrow(ProjectFileError);
    expect(bad((d) => (d.timeline.audio[0][0].duckUnder = 'radio'))).toThrow(ProjectFileError);
    expect(bad((d) => (d.timeline.overlay[0].entrance = 7))).toThrow(ProjectFileError);
    expect(bad((d) => (d.timeline.overlay[1].track = 'music'))).toThrow(ProjectFileError);
    expect(bad((d) => delete d.timeline.overlay[0].assetId)).toThrow(ProjectFileError);
    expect(bad((d) => (d.timeline.text[0].group = 3))).toThrow(ProjectFileError);
  });
});
