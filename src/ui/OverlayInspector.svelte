<script lang="ts">
  // A picture or video over the video (V20: a logo in a corner, picture-in-picture): when it
  // shows, its size and place (as text is placed), how see-through it is, its fades and, for a
  // video, its trim and its own sound.
  import type { App } from '../app/app.ts';
  import {
    moveOverlayItem,
    setOverlayDuration,
    setOverlayFades,
    setOverlayMotion,
    setOverlayOpacity,
    setOverlayPlacement,
    setOverlaySound,
    setSoundWave,
    showOverlayForWholeVideo,
    swapOverlay,
    trimOverlay,
  } from '../app/overlay-commands.ts';
  import { toMediaUrl } from '../core/media-url.ts';
  import {
    DEFAULT_MOVE_SECONDS,
    OVERLAY_MOVES,
    overlappingOverlays,
    overlayDuration,
  } from '../core/model/overlay.ts';
  import { AUDIO_TRACK_NAMES, mainTrackDuration } from '../core/model/timeline.ts';
  import type {
    AudioTrackIndex,
    OverlayItem,
    OverlayMove,
    TextPosition,
  } from '../core/model/types.ts';
  import ColourPicker from './ColourPicker.svelte';
  import GroupWith from './GroupWith.svelte';
  import { fileNameOf } from '../core/project/relocate.ts';
  import Icon from './Icon.svelte';
  import NumberField from './NumberField.svelte';
  import PercentField from './PercentField.svelte';
  import TimeField from './TimeField.svelte';
  import Why from './Why.svelte';

  let { app, item }: { app: App; item: OverlayItem } = $props();
  const PLACES: [TextPosition, string][] = [
    ['top-left', 'Top left'],
    ['top', 'Top'],
    ['top-right', 'Top right'],
    ['left', 'Left'],
    ['centre', 'Centre'],
    ['right', 'Right'],
    ['bottom-left', 'Bottom left'],
    ['bottom', 'Bottom'],
    ['bottom-right', 'Bottom right'],
  ];
  const store = $derived(app.store);
  const project = $derived($store.history.present);
  const asset = $derived(
    item.type === 'wave' ? undefined : project.media.find((m) => m.id === item.assetId),
  );
  const length = $derived(overlayDuration(item));
  const videoEnd = $derived(mainTrackDuration(project.timeline.main));
  /** The picture itself, or a video's thumbnail. */
  const thumb = $derived.by(() => {
    if (item.type === 'wave') return null;
    const path = item.type === 'image' ? asset?.path : $store.assets[item.assetId]?.thumbPath;
    return path ? toMediaUrl(path) : null;
  });
  /** Another that shows at the same time, by its file's name: which of the two is in front. */
  const other = $derived.by(() => {
    const [first] = overlappingOverlays(project.timeline.overlay ?? [], item.id);
    if (first?.type === 'wave') return 'the sound wave';
    const file = first && project.media.find((m) => m.id === first.assetId);
    return file ? fileNameOf(file.path) : null;
  });
  /** SG49: an entrance or exit changed; the time it takes is kept. */
  const motion = (change: { entrance?: OverlayMove | null; exit?: OverlayMove | null }) =>
    (actionError = app.edit(setOverlayMotion(item.id, change)));
  let actionError: string | null = $state(null);
</script>

<div class="head">
  <div class="thumb" style:background-image={thumb ? `url("${thumb}")` : null}>
    {#if !thumb}<Icon name="pip" />{/if}
  </div>
  <div class="who">
    <div class="title">
      {item.type === 'wave'
        ? `Sound wave of the ${AUDIO_TRACK_NAMES[item.track].toLowerCase()}`
        : asset
          ? fileNameOf(asset.path)
          : 'Missing file'}
    </div>
    <div class="kind">
      {item.type === 'image'
        ? 'Picture over the video'
        : item.type === 'wave'
          ? 'Sound wave over the video'
          : 'Video over the video'} ·
      <span class="len">{length.toFixed(2)} s</span>
    </div>
  </div>
</div>

<section>
  <h3>Timing <span class="syl">11.1</span></h3>
  <div class="prop-row">
    <TimeField
      label="Starts at"
      value={item.start}
      commit={(t) => app.edit(moveOverlayItem(item.id, t))}
    />
    {#if item.type !== 'video'}
      <TimeField
        label="Duration"
        value={item.duration}
        commit={(t) => app.edit(setOverlayDuration(item.id, t))}
      />
    {/if}
  </div>
  {#if item.type === 'video'}
    <div class="prop-row">
      <TimeField
        label="Start point"
        value={item.in}
        commit={(t) => app.edit(trimOverlay(item.id, { in: t, out: item.out }))}
      />
      <TimeField
        label="End point"
        value={item.out}
        commit={(t) => app.edit(trimOverlay(item.id, { in: item.in, out: t }))}
      />
    </div>
  {/if}
  <div class="prop-buttons">
    <button onclick={() => (actionError = app.edit(moveOverlayItem(item.id, $store.playhead)))}
      >Start at the playhead</button
    >
    {#if item.type !== 'video'}
      <button onclick={() => (actionError = app.edit(showOverlayForWholeVideo(item.id)))}
        >Show for the whole video</button
      >
    {/if}
  </div>
  {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
  <p class="hint">
    {#if item.start >= videoEnd}
      Starts after the video ends ({videoEnd.toFixed(2)} s), so it will not be seen.
    {:else}
      Shows {item.start.toFixed(2)} – {Math.min(item.start + length, videoEnd).toFixed(2)} s{item.start +
        length >
      videoEnd + 1e-9
        ? ', ending with the video'
        : ''}.
    {/if}
  </p>
</section>

<section>
  <h3>Size &amp; place <span class="syl">11.1</span></h3>
  <div class="prop-row">
    <NumberField
      label="Width"
      value={item.widthPercent}
      unit="%"
      example="25"
      commit={(n) => app.edit(setOverlayPlacement(item.id, { widthPercent: n }))}
    />
    <NumberField
      label="Margin"
      value={item.margin}
      unit="px"
      example="20"
      commit={(n) => app.edit(setOverlayPlacement(item.id, { margin: n }))}
    />
  </div>
  <div class="prop-row">
    <NumberField
      label="Move right"
      value={item.right ?? 0}
      unit="%"
      example="10"
      commit={(n) => app.edit(setOverlayPlacement(item.id, { right: n }))}
    />
    <NumberField
      label="Move down"
      value={item.down ?? 0}
      unit="%"
      example="10"
      commit={(n) => app.edit(setOverlayPlacement(item.id, { down: n }))}
    />
  </div>
  <div class="prop-row">
    <span class="prop-label" id="over-place-{item.id}">Place on the screen</span>
    <!-- A small screen: click where the picture goes (the nine places, as for text). -->
    <div class="prop-wide place">
      <div class="screen" role="group" aria-labelledby="over-place-{item.id}">
        {#each PLACES as [position, name] (position)}
          <button
            aria-label={name}
            title={name}
            aria-pressed={item.position === position}
            class="spot {position}"
            onclick={() => (actionError = app.edit(setOverlayPlacement(item.id, { position })))}
            ><i aria-hidden="true"></i></button
          >
        {/each}
      </div>
    </div>
  </div>
  {#if other}
    <div class="prop-buttons">
      <button
        title={item.above
          ? `Show ${other} on top of this where they cover each other`
          : `Show this on top of ${other} where they cover each other`}
        onclick={() => (actionError = app.edit(swapOverlay(item.id, !item.above)))}
        >{item.above ? 'Put behind' : 'Bring in front of'} {other}</button
      >
    </div>
  {/if}
  <p class="hint">
    It keeps its shape. The margin is the gap to the edges it is placed against. Move right and Move
    down (in % of the screen; a minus moves it left or up) put it on a spot; it stays on the screen.
  </p>
</section>

{#if item.type === 'wave'}
  <section>
    <h3>Sound wave <span class="syl">11.1</span></h3>
    <div class="prop-row">
      <span class="prop-label">Sound of</span>
      <select
        aria-label="Sound of"
        value={String(item.track)}
        onchange={(e) =>
          (actionError = app.edit(
            setSoundWave(item.id, { track: Number(e.currentTarget.value) as AudioTrackIndex }),
          ))}
      >
        {#each AUDIO_TRACK_NAMES as name, track (name)}
          <option value={String(track)}>{name} track</option>
        {/each}
      </select>
    </div>
    <div class="prop-row">
      <span class="prop-label">Colour</span>
      <div class="prop-wide colour">
        <ColourPicker
          label="Wave colour"
          text={item.colour.toUpperCase()}
          value={item.colour}
          onchange={(colour) => app.edit(setSoundWave(item.id, { colour }))}
        />
      </div>
    </div>
    <p class="hint">
      It moves with the sound of that track, as podcast clips show a voice. The width sets its size
      (it is a quarter as tall as it is wide).
    </p>
  </section>
{/if}

<section>
  <h3>Movement <span class="syl">11.1</span></h3>
  <div class="prop-row">
    <span class="prop-label">Comes in</span>
    <select
      aria-label="Comes in"
      value={item.entrance ?? 'none'}
      onchange={(e) =>
        motion({
          entrance:
            e.currentTarget.value === 'none' ? null : (e.currentTarget.value as OverlayMove),
        })}
    >
      <option value="none">Appears</option>
      {#each OVERLAY_MOVES as [value, name] (value)}
        <option {value}>{name}</option>
      {/each}
    </select>
  </div>
  <div class="prop-row">
    <span class="prop-label">Goes out</span>
    <select
      aria-label="Goes out"
      value={item.exit ?? 'none'}
      onchange={(e) =>
        motion({
          exit: e.currentTarget.value === 'none' ? null : (e.currentTarget.value as OverlayMove),
        })}
    >
      <option value="none">Disappears</option>
      {#each OVERLAY_MOVES as [value, , name] (value)}
        <option {value}>{name}</option>
      {/each}
    </select>
  </div>
  {#if item.entrance || item.exit}
    <div class="prop-row">
      <TimeField
        label="Movement time"
        value={item.moveSeconds ?? DEFAULT_MOVE_SECONDS}
        commit={(t) => app.edit(setOverlayMotion(item.id, { moveSeconds: t }))}
      />
    </div>
  {/if}
  <p class="hint">It slides in from an edge or grows where it is placed, and slows into place.</p>
</section>

<section>
  <h3>Opacity &amp; fades <span class="syl">11.1</span></h3>
  <div class="prop-row">
    <PercentField
      label="Opacity"
      value={item.opacity}
      commit={(v) => app.edit(setOverlayOpacity(item.id, v))}
    />
  </div>
  <div class="prop-row">
    <TimeField
      label="Fade in"
      value={item.fadeIn ?? 0}
      commit={(t) => app.edit(setOverlayFades(item.id, { in: t, out: item.fadeOut ?? 0 }))}
    />
    <TimeField
      label="Fade out"
      value={item.fadeOut ?? 0}
      commit={(t) => app.edit(setOverlayFades(item.id, { in: item.fadeIn ?? 0, out: t }))}
    />
  </div>
  <p class="hint">100 % is solid; a lower opacity lets the video show through (a watermark).</p>
</section>

{#if item.type === 'video'}
  <section>
    <h3>Its sound <span class="syl">11.1</span></h3>
    <div class="prop-row">
      <label class="prop-check">
        <input
          type="checkbox"
          checked={!item.muted}
          onchange={(e) =>
            (actionError = app.edit(setOverlaySound(item.id, { muted: !e.currentTarget.checked })))}
        />
        Play its sound
      </label>
    </div>
    {#if !item.muted}
      <div class="prop-row">
        <PercentField
          label="Volume"
          value={item.volume}
          commit={(v) => app.edit(setOverlaySound(item.id, { volume: v }))}
        />
      </div>
    {/if}
    <p class="hint">Off at first, so it does not talk over the main video.</p>
  </section>
{/if}

{#key item.id}<GroupWith {app} id={item.id} />{/key}

<section>
  <Why tool="overlay" />
</section>

<style>
  .head {
    display: flex;
    gap: 10px;
    align-items: center;
    padding: 12px;
    border-bottom: 1px solid var(--line);
  }
  .thumb {
    width: 54px;
    height: 32px;
    flex: none;
    border-radius: 4px;
    border: 1px solid var(--line);
    background: var(--bg-3) center / cover no-repeat;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--tx-3);
  }
  .who {
    min-width: 0;
  }
  .title {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .kind {
    color: var(--tx-3);
    font-size: 12px;
  }
  section {
    padding: 10px 12px;
    border-bottom: 1px solid var(--line);
  }
  h3 {
    font-size: 12.5px;
    margin: 0 0 8px;
    display: flex;
    gap: 6px;
    align-items: center;
  }
  .syl {
    font-size: 10px;
    color: var(--tx-3);
    border: 1px solid var(--line-strong);
    border-radius: 3px;
    padding: 0 4px;
  }
  /* One under the other: "Show for the whole video" is too long for half a narrow panel. */
  .prop-buttons {
    --n: 1;
  }
  .prop-buttons button {
    font-size: 12px;
  }
  /* The screen: the frame's shape, split into thirds; the chosen spot shows a small picture. */
  .place {
    display: flex;
    justify-content: flex-end;
  }
  .screen {
    width: 120px;
    aspect-ratio: 16 / 9;
    display: grid;
    grid-template: repeat(3, 1fr) / repeat(3, 1fr);
    padding: 3px;
    gap: 2px;
    box-sizing: border-box;
    background: var(--bg-0);
    border: 1px solid var(--line-strong);
    border-radius: 6px;
  }
  .spot {
    height: auto;
    min-width: 0;
    padding: 2px;
    display: flex;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 3px;
    color: var(--tx-3);
  }
  .spot:hover {
    background: var(--bg-3);
  }
  .spot i {
    width: 12px;
    height: 8px;
    border-radius: 1px;
    background: currentColor;
    opacity: 0.35;
  }
  .spot[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
    color: var(--accent);
  }
  .spot[aria-pressed='true'] i {
    opacity: 1;
  }
  .spot.top-left,
  .spot.left,
  .spot.bottom-left {
    justify-content: flex-start;
  }
  .spot.top,
  .spot.centre,
  .spot.bottom {
    justify-content: center;
  }
  .spot.top-right,
  .spot.right,
  .spot.bottom-right {
    justify-content: flex-end;
  }
  .spot.top-left,
  .spot.top,
  .spot.top-right {
    align-items: flex-start;
  }
  .spot.left,
  .spot.centre,
  .spot.right {
    align-items: center;
  }
  .spot.bottom-left,
  .spot.bottom,
  .spot.bottom-right {
    align-items: flex-end;
  }
  .hint {
    color: var(--tx-3);
    font-size: 11.5px;
    margin: 6px 0 0;
  }
  .error {
    margin: 0 0 8px;
    color: var(--danger);
    font-size: 11.5px;
  }
</style>
