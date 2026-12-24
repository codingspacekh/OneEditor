<script lang="ts">
  // Export video (screen 12; V16, V17, T7): where the video will be played, the file format and
  // compression, the settings, the estimated file size and the pros and cons of the format.
  import Why from './Why.svelte';
  import Dialog from './Dialog.svelte';
  import { untrack } from 'svelte';
  import type { App } from '../app/app.ts';
  import {
    CONTAINERS,
    EXPORT_FPS,
    PRESETS,
    audioKbps,
    estimateSize,
    formatNotes,
    presetSettings,
    validateExport,
    videoKbps,
    type Compression,
    type Container,
    type ExportFps,
    type ExportSettings,
    type PresetId,
    type Quality,
  } from '../core/render/formats.ts';
  import Icon, { type IconName } from './Icon.svelte';
  import NumberField from './NumberField.svelte';
  import { fileNameOf } from '../core/project/relocate.ts';

  let { app, onclose }: { app: App; onclose: () => void } = $props();
  const store = $derived(app.store);
  const project = $derived($store.history.present);

  let preset: PresetId = $state('youtube');
  let format: ExportSettings = $state(
    untrack(() => presetSettings('youtube', app.store.get().history.present.settings)),
  );
  let alsoSave = $state(true);
  /** V17: a width and height typed by the student. */
  let customSize = $state(false);

  /** A typed width or height, checked as the export will check it. */
  function setSide(side: 'width' | 'height', n: number): string | null {
    try {
      validateExport({ ...format, [side]: n });
    } catch (error) {
      return (error as Error).message;
    }
    change({ [side]: n });
    return null;
  }

  const QUALITIES: Quality[] = ['low', 'medium', 'high', 'best'];
  const QUALITY_NAMES: Record<Quality, string> = {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    best: 'Best',
  };
  const ICONS: Record<PresetId, IconName> = {
    youtube: 'export',
    'mobile-medium': 'screen',
    'mobile-small': 'screen',
    'dvd-pal': 'video',
    'dvd-ntsc': 'video',
    bluray: 'screen',
    custom: 'filter',
  };

  const summary = $derived(app.exportSummary(format));
  const notes = $derived(formatNotes(format.container, format.compression));

  /**
   * Sizes offered: the project's, each video's own (V17: "the same resolution as the original
   * file", e.g. 852 × 480), the project's shape at common sizes, and the DVD sizes; or Custom.
   */
  const sizes = $derived.by(() => {
    const s = project.settings;
    const even = (n: number) => 2 * Math.round(n / 2);
    const sources = project.timeline.main.flatMap((item) => {
      if (item.type !== 'video') return [];
      const size = $store.assets[item.assetId]?.size;
      const asset = project.media.find((m) => m.id === item.assetId);
      return size && asset
        ? [{ w: even(size.width), h: even(size.height), note: `same as ${fileNameOf(asset.path)}` }]
        : [];
    });
    // The project's shape by its shorter side, so a vertical project is offered 1080 × 1920.
    const upright = s.height > s.width;
    const byShortSide = [1080, 720, 540, 480, 360].map((side) => ({
      w: upright ? side : even((side * s.width) / s.height),
      h: upright ? even((side * s.height) / s.width) : side,
      note: side === 1080 ? 'Full HD' : side === 720 ? 'HD' : '',
    }));
    const list = [
      { w: s.width, h: s.height, note: 'same as project' },
      ...sources,
      ...byShortSide,
      { w: 720, h: 576, note: 'DVD PAL' },
      { w: 720, h: 480, note: 'DVD NTSC' },
      { w: format.width, h: format.height, note: '' },
    ];
    return list.filter(({ w, h }, i) => list.findIndex((x) => x.w === w && x.h === h) === i);
  });

  function choosePreset(id: PresetId): void {
    preset = id;
    format = presetSettings(id, project.settings);
  }

  /** Any change by hand makes this a custom export. */
  function change(update: Partial<ExportSettings>): void {
    const next = { ...format, ...update };
    if (!CONTAINERS[next.container].lossless) next.compression = 'lossy';
    format = next;
    preset = 'custom';
  }

  function stepQuality(by: number): void {
    const i = QUALITIES.indexOf(format.quality) + by;
    if (i >= 0 && i < QUALITIES.length) change({ quality: QUALITIES[i]! });
  }

  function megabytes(bytes: number): string {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
    if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
    return `${Math.max(1, Math.round(bytes / 1e3))} kB`;
  }
  const sizeLabel = (s: { bytes: number; upTo: boolean }) =>
    `${s.upTo ? 'up to ' : '≈ '}${megabytes(s.bytes)}`;

  const compare = $derived.by(() => {
    const s = project.settings;
    const sized = (f: ExportSettings) => estimateSize(f, summary.duration, summary.hasAudio);
    return [
      { name: 'This export', size: summary },
      { name: 'Mobile (small)', size: sized(presetSettings('mobile-small', s)) },
      { name: 'DVD', size: sized(presetSettings('dvd-pal', s)) },
      {
        name: 'Lossless AVI',
        size: sized({ ...presetSettings('custom', s), container: 'avi', compression: 'lossless' }),
      },
    ];
  });

  /** "H.264 video · AAC sound · 6221 + 192 kbit/s"; without the sound when the video has none. */
  const codecLine = $derived.by(() => {
    const both = CONTAINERS[format.container].codecs[format.compression];
    const codec = summary.hasAudio ? both : both.split(' · ')[0]!;
    if (format.compression === 'lossless') return codec;
    const rate = summary.hasAudio
      ? `${videoKbps(format)} + ${audioKbps(format)}`
      : `${videoKbps(format)}`;
    return `${codec} · ${rate} kbit/s`;
  });

  function exportNow(): void {
    void app.exportVideo({ format: { ...format }, alsoSaveProject: alsoSave });
    onclose();
  }
</script>

<Dialog label="Export video" syllabus="11.1 exporting · compressing" width={860} {onclose}>
  <div class="cols">
    <div class="col">
      <h3>Where will it be played?</h3>
      <div class="presets">
        {#each PRESETS as p (p.id)}
          {@const f = presetSettings(p.id, project.settings)}
          <button class="preset" aria-pressed={preset === p.id} onclick={() => choosePreset(p.id)}>
            <Icon name={ICONS[p.id]} />
            <span class="pl">
              <b>{p.label}</b>
              <small
                >{p.id === 'custom'
                  ? p.hint
                  : `${f.width}×${f.height} · ${CONTAINERS[f.container].label}`}</small
              >
            </span>
          </button>
        {/each}
      </div>
    </div>

    <div class="col">
      <h3>File format (container)</h3>
      <div class="seg containers">
        {#each Object.entries(CONTAINERS) as [id, c] (id)}
          <button
            aria-pressed={format.container === id}
            onclick={() => change({ container: id as Container })}>{c.label}</button
          >
        {/each}
      </div>

      <h3>Compression</h3>
      <div class="compression">
        {#each [['lossy', 'Lossy', 'Removes detail you are unlikely to notice. Much smaller file.'], ['lossless', 'Lossless', 'Keeps every pixel. Available in MOV and AVI.']] as [value, name, note] (value)}
          <label
            class="radio"
            class:off={value === 'lossless' && !CONTAINERS[format.container].lossless}
          >
            <input
              type="radio"
              name="compression"
              aria-label={name}
              checked={format.compression === value}
              disabled={value === 'lossless' && !CONTAINERS[format.container].lossless}
              onchange={() => change({ compression: value as Compression })}
            />
            <span><b>{name}</b> <small>{note}</small></span>
          </label>
        {/each}
      </div>

      <h3>Settings</h3>
      <div class="grid">
        <label for="export-size">Resolution</label>
        <select
          id="export-size"
          value={customSize ? 'custom' : `${format.width}x${format.height}`}
          onchange={(e) => {
            customSize = e.currentTarget.value === 'custom';
            if (customSize) return;
            const [w, h] = e.currentTarget.value.split('x').map(Number);
            change({ width: w!, height: h! });
          }}
        >
          {#each sizes as s (`${s.w}x${s.h}`)}
            <option value="{s.w}x{s.h}">{s.w} × {s.h}{s.note ? ` (${s.note})` : ''}</option>
          {/each}
          <option value="custom">Custom size…</option>
        </select>
        {#if customSize}
          <div class="custom-size">
            <NumberField
              label="Width"
              value={format.width}
              unit="px"
              example="854"
              commit={(n) => setSide('width', n)}
            />
            <NumberField
              label="Height"
              value={format.height}
              unit="px"
              example="480"
              commit={(n) => setSide('height', n)}
            />
          </div>
        {/if}
        <label for="export-fps">Frame rate</label>
        <select
          id="export-fps"
          value={String(format.fps)}
          onchange={(e) => change({ fps: Number(e.currentTarget.value) as ExportFps })}
        >
          {#each EXPORT_FPS as fps (fps)}
            <option value={String(fps)}
              >{fps} fps{fps === project.settings.fps ? ' (same as project)' : ''}</option
            >
          {/each}
        </select>
        <span class="lbl">Codec</span>
        <span class="codec">{codecLine}</span>
        <span class="lbl">Quality</span>
        <div class="quality">
          <button
            class="sm"
            disabled={format.compression === 'lossless' || format.quality === 'low'}
            onclick={() => stepQuality(-1)}>Smaller</button
          >
          <span class="q"
            >{format.compression === 'lossless'
              ? 'Every pixel'
              : QUALITY_NAMES[format.quality]}</span
          >
          <button
            class="sm"
            disabled={format.compression === 'lossless' || format.quality === 'best'}
            onclick={() => stepQuality(1)}>Better</button
          >
        </div>
      </div>

      <div class="estimate">
        <div>
          <small>Estimated file size · {summary.duration.toFixed(1)} s</small>
          <b aria-label="Estimated file size">{sizeLabel(summary)}</b>
        </div>
        <ul aria-label="Compare sizes">
          {#each compare as row (row.name)}
            <li><span>{row.name}</span> <b>{sizeLabel(row.size)}</b></li>
          {/each}
        </ul>
      </div>

      <div class="notes">
        <b>{notes.title}</b>
        <ul>
          {#each notes.pros as pro (pro)}<li class="pro">+ {pro}</li>{/each}
          {#each notes.cons as con (con)}<li class="con">− {con}</li>{/each}
        </ul>
      </div>

      <Why tool="export" title="Why choose a format and size?" />
    </div>
  </div>

  {#snippet buttons()}
    <label class="radio">
      <input type="checkbox" bind:checked={alsoSave} />
      Also save the project (.mve) so I can edit it later
    </label>
    <span class="spacer"></span>
    <button onclick={onclose}>Cancel</button>
    <button class="primary" onclick={exportNow}><Icon name="export" size={14} /> Export</button>
  {/snippet}
</Dialog>

<style>
  .custom-size {
    grid-column: 1 / -1;
  }
  h3 {
    font-size: 12px;
    color: var(--tx-2);
    margin: 10px 0 6px;
  }
  .col > h3:first-child {
    margin-top: 0;
  }
  .cols {
    display: grid;
    grid-template-columns: 250px 1fr;
    gap: 18px;
  }
  .presets {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .preset {
    justify-content: flex-start;
    gap: 10px;
    padding: 8px 10px;
    text-align: left;
  }
  .preset[aria-pressed='true'],
  .containers button[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .pl {
    display: flex;
    flex-direction: column;
  }
  .pl small,
  .radio small {
    color: var(--tx-3);
    font-size: 11px;
  }
  .containers {
    display: flex;
  }
  .containers button {
    flex: 1;
  }
  .compression {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .radio {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    font-size: 12.5px;
  }
  .radio.off {
    opacity: 0.5;
  }
  .grid {
    display: grid;
    grid-template-columns: 96px 1fr;
    gap: 6px 10px;
    align-items: center;
    font-size: 12.5px;
  }
  .grid label,
  .lbl {
    color: var(--tx-2);
    font-size: 12px;
  }
  .codec {
    color: var(--tx-2);
  }
  .quality {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .q {
    min-width: 70px;
    text-align: center;
    font-weight: 600;
  }
  .estimate {
    margin-top: 12px;
    display: flex;
    gap: 16px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg-2);
  }
  .estimate > div {
    display: flex;
    flex-direction: column;
  }
  .estimate small {
    color: var(--tx-3);
    font-size: 11px;
  }
  .estimate > div > b {
    font-size: 22px;
  }
  .estimate ul {
    flex: 1;
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 11.5px;
    color: var(--tx-2);
  }
  .estimate li {
    display: flex;
    justify-content: space-between;
  }
  .notes {
    margin-top: 10px;
    font-size: 12px;
  }
  .notes ul {
    margin: 6px 0 0;
    padding: 0;
    list-style: none;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px 12px;
  }
  .pro {
    color: var(--ok, #5fe0a5);
  }
  .con {
    color: var(--danger);
  }
  .spacer {
    flex: 1;
  }
</style>
