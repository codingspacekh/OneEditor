<script lang="ts">
  // Inspector (screens 01–04): change the selected clip or text by typing exact values
  // (V2, V4–V7, V12, V13, V14).
  import PropertySearch from './PropertySearch.svelte';
  import { propertyFilter } from './property-search.ts';
  import type { App } from '../app/app.ts';
  import {
    duplicateText,
    moveTimedItem,
    repeatClip,
    setClipMuted,
    setClipSpeed,
    setSpeedRamp,
    setClipTurn,
    setClipVolume,
    setDuration,
    trimClip,
    unlinkClipSound,
  } from '../app/commands.ts';
  import { newId } from '../core/model/factory.ts';
  import { itemDuration, layoutMain, MAX_SPEED } from '../core/model/timeline.ts';
  import GroupWith from './GroupWith.svelte';
  import { fileNameOf } from '../core/project/relocate.ts';
  import { toMediaUrl } from '../core/media-url.ts';
  import { turnLabel } from '../core/effects/turn.ts';
  import AudioInspector from './AudioInspector.svelte';
  import OverlayInspector from './OverlayInspector.svelte';
  import type { AudioTrackIndex, ImageClip, VideoClip } from '../core/model/types.ts';
  import ClipLookInspector from './ClipLookInspector.svelte';
  import PercentField from './PercentField.svelte';
  import Icon from './Icon.svelte';
  import { ui, type InspectorTab } from './ui-state.svelte.ts';
  import TextInspector from './TextInspector.svelte';
  import NumberField from './NumberField.svelte';
  import TimeField from './TimeField.svelte';
  import Why from './Why.svelte';

  let { app }: { app: App } = $props();
  const store = $derived(app.store);
  /** SG85: 8× and 16× for a clip without sound (a time-lapse). */
  const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4, 8, 16];
  /** V19: the turns offered, [degrees clockwise, button, name]. */
  const TURNS = [
    [0, '0°', 'Not turned'],
    [90, '↻ 90°', 'Turn 90° clockwise'],
    [180, '180°', 'Turn 180°'],
    [270, '↺ 90°', 'Turn 90° anticlockwise'],
  ] as const;

  const project = $derived($store.history.present);
  const laid = $derived(
    layoutMain(project.timeline.main).find((l) => l.item.id === $store.selection),
  );
  const item = $derived(laid?.item);
  const textItem = $derived(project.timeline.text.find((t) => t.id === $store.selection));
  /** V20: a selected picture or video over the video. */
  const overItem = $derived(project.timeline.overlay?.find((o) => o.id === $store.selection));
  /** A selected music, voiceover or sound effect clip, with its track. */
  const sound = $derived.by(() => {
    for (const [track, items] of project.timeline.audio.entries()) {
      const found = items.find((a) => a.id === $store.selection);
      if (found) return { item: found, track: track as AudioTrackIndex };
    }
    return null;
  });

  /** V13: the clip's sound goes onto an audio track, which is then selected. */
  function separateSound(clipId: string): void {
    const id = newId();
    actionError = app.edit(unlinkClipSound(clipId, id));
    if (!actionError) app.select(id);
  }
  const TEXT_KINDS = { caption: 'Caption', subtitle: 'Subtitle', credits: 'Credits' };
  const asset = $derived(
    item && item.type !== 'title' ? project.media.find((m) => m.id === item.assetId) : undefined,
  );
  let actionError: string | null = $state(null);

  /** The tabs each kind of item has; the student's last choice is kept when it exists here. */
  const tabs = $derived<[InspectorTab, string][]>(
    !item
      ? []
      : item.type === 'video'
        ? [
            ['clip', 'Clip'],
            ['audio', 'Audio'],
            ['effects', 'Effects'],
          ]
        : item.type === 'image'
          ? [
              ['clip', 'Clip'],
              ['effects', 'Effects'],
            ]
          : [
              ['text', 'Text'],
              ['effects', 'Effects'],
            ],
  );
  const tab = $derived(tabs.some(([t]) => t === ui.inspectorTab) ? ui.inspectorTab : tabs[0]?.[0]);

  /** A small picture of the item for the header. */
  const thumb = $derived.by(() => {
    if (!item) return null;
    if (item.type === 'title') {
      return item.background.kind === 'colour' ? { colour: item.background.colour } : null;
    }
    const status = $store.assets[item.assetId];
    if (item.type === 'image' && asset) return { url: toMediaUrl(asset.path) };
    return status?.thumbPath ? { url: toMediaUrl(status.thumbPath) } : null;
  });

  /** Source time under the playhead, for "set to playhead". */
  function sourceTimeAtPlayhead(): number | null {
    if (!laid || laid.item.type !== 'video') return null;
    const t = $store.playhead;
    if (t < laid.start || t > laid.end) return null;
    return laid.item.in + (t - laid.start) * laid.item.speed;
  }

  /** SG44: a copy of the caption right after it, then selected. */
  function duplicate(id: string): void {
    const copy = newId();
    actionError = app.edit(duplicateText(id, copy));
    if (!actionError) app.select(copy);
  }

  /** SG51: a speed ramp from the clip's speed (or its ramp's) to another. */
  function ramp(clip: VideoClip, change: { from?: number; to?: number }): string | null {
    const from = change.from ?? clip.ramp?.from ?? clip.speed;
    const to = change.to ?? clip.ramp?.to ?? clip.speed;
    return app.edit(setSpeedRamp(clip.id, { from, to }));
  }

  function setFromPlayhead(side: 'in' | 'out'): void {
    if (!item || item.type !== 'video') return;
    const t = sourceTimeAtPlayhead();
    actionError =
      t === null
        ? 'Move the playhead over this clip first.'
        : app.edit(
            trimClip(item.id, {
              in: side === 'in' ? t : item.in,
              out: side === 'out' ? t : item.out,
            }),
          );
  }
  /** Property search: the words typed, and how many settings match (−1: no search). */
  let search = $state('');
  let found = $state(-1);
  /** A tab's sections show when it is open, or while searching (a search looks in every tab). */
  const shows = (t: InspectorTab) => tab === t || search.trim() !== '';
</script>

{#snippet turnAndFlip(clip: VideoClip | ImageClip)}
  {@const flips = { flipH: clip.flipH === true, flipV: clip.flipV === true }}
  <section>
    <h3>Turn & flip <span class="syl">11.1</span></h3>
    <div class="prop-buttons turns" style:--n="4">
      {#each TURNS as [turn, text, name] (turn)}
        <button
          aria-label={name}
          title={name}
          aria-pressed={(clip.turn ?? 0) === turn}
          onclick={() => (actionError = app.edit(setClipTurn(clip.id, { ...flips, turn })))}
          >{text}</button
        >
      {/each}
    </div>
    <div class="prop-buttons flips">
      <button
        aria-label="Flip horizontally"
        aria-pressed={flips.flipH}
        onclick={() =>
          (actionError = app.edit(
            setClipTurn(clip.id, { turn: clip.turn ?? 0, ...flips, flipH: !flips.flipH }),
          ))}>⇆ Flip horizontally</button
      >
      <button
        aria-label="Flip vertically"
        aria-pressed={flips.flipV}
        onclick={() =>
          (actionError = app.edit(
            setClipTurn(clip.id, { turn: clip.turn ?? 0, ...flips, flipV: !flips.flipV }),
          ))}>⇅ Flip vertically</button
      >
    </div>
    <p class="hint">{turnLabel(clip)}</p>
    <Why tool="turn" />
  </section>
{/snippet}

<aside
  class="inspector prop-panel"
  aria-label="Inspector"
  {@attach propertyFilter(search, (n) => (found = n))}
>
  <div class="panel-h">Inspector</div>
  <PropertySearch bind:value={search} {found} />
  {#if sound}
    {#key sound.item.id}<AudioInspector {app} item={sound.item} track={sound.track} />{/key}
  {:else if overItem}
    {#key overItem.id}<OverlayInspector {app} item={overItem} />{/key}
  {:else if textItem}
    <div class="head">
      <div class="thumb text">
        <Icon name={textItem.kind === 'credits' ? 'credits' : 'caption'} />
      </div>
      <div class="who">
        <div class="title">{textItem.text.split('\n')[0] || TEXT_KINDS[textItem.kind]}</div>
        <div class="kind">
          {TEXT_KINDS[textItem.kind]} · <span class="len">{textItem.duration.toFixed(2)} s</span>
        </div>
      </div>
    </div>
    <section>
      <h3>Timing <span class="syl">11.4</span></h3>
      <div class="prop-row">
        <TimeField
          label="Starts at"
          value={textItem.start}
          commit={(t) => app.edit(moveTimedItem(textItem.id, t))}
        />
        <TimeField
          label="Duration"
          value={textItem.duration}
          commit={(t) => app.edit(setDuration(textItem.id, t))}
        />
      </div>
      <div class="prop-buttons">
        <button
          title="A copy with the same words, style and effects, right after this one"
          onclick={() => duplicate(textItem.id)}>Duplicate</button
        >
      </div>
      {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
    </section>
    {#key textItem.id}<GroupWith {app} id={textItem.id} />{/key}
    {#key textItem.id}<TextInspector {app} item={textItem} />{/key}
  {:else if !item}
    <p class="empty">Select a clip on the timeline to change it.</p>
  {:else}
    <div class="head">
      <div
        class="thumb"
        style:background-image={thumb?.url ? `url("${thumb.url}")` : null}
        style:background-color={thumb?.colour ?? null}
      >
        {#if !thumb}<Icon name={item.type === 'title' ? 'title' : 'video'} />{/if}
      </div>
      <div class="who">
        <div class="title">
          {asset
            ? fileNameOf(asset.path)
            : item.type === 'title'
              ? item.text.split('\n')[0] || 'Title slide'
              : 'Clip'}
        </div>
        <div class="kind">
          {item.type === 'video'
            ? 'Video clip'
            : item.type === 'image'
              ? 'Still image'
              : 'Title slide'} ·
          <span class="len">{itemDuration(item).toFixed(2)} s</span>
        </div>
      </div>
    </div>

    {#if item.type !== 'video'}
      <section>
        <h3>Duration <span class="syl">11.1</span></h3>
        <div class="prop-row">
          <TimeField
            label="Duration"
            value={item.duration}
            commit={(t) => app.edit(setDuration(item.id, t))}
          />
        </div>
        <Why tool="duration" />
      </section>
    {/if}

    <div class="tabs">
      <div class="seg small" role="tablist" aria-label="Inspector">
        {#each tabs as [value, name] (value)}
          <button role="tab" aria-selected={tab === value} onclick={() => (ui.inspectorTab = value)}
            >{name}</button
          >
        {/each}
      </div>
    </div>

    <!-- A search looks in every tab: their sections show one after another, filtered. -->
    {#if item.type === 'video' && shows('clip')}
      <section>
        <h3>Trim <span class="syl">11.1</span></h3>
        <div class="prop-row">
          <TimeField
            label="Start point"
            value={item.in}
            commit={(t) => app.edit(trimClip(item.id, { in: t, out: item.out }))}
          />
          <TimeField
            label="End point"
            value={item.out}
            commit={(t) => app.edit(trimClip(item.id, { in: item.in, out: t }))}
          />
        </div>
        <div class="prop-buttons">
          <button onclick={() => setFromPlayhead('in')}>Set start to playhead</button>
          <button onclick={() => setFromPlayhead('out')}>Set end to playhead</button>
        </div>
        {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
        <Why tool="trim" />
      </section>

      <section>
        <h3>Speed <span class="syl">11.1</span></h3>
        <div class="prop-buttons speeds" style:--n="4">
          {#each SPEEDS as speed (speed)}
            <button
              aria-pressed={!item.ramp && item.speed === speed}
              onclick={() => (actionError = app.edit(setClipSpeed(item.id, speed)))}
              >{speed}×</button
            >
          {/each}
        </div>
        <div class="prop-row">
          <NumberField
            label="Speed"
            value={item.speed}
            unit="×"
            example="1.25"
            commit={(n) => app.edit(setClipSpeed(item.id, n))}
          />
        </div>
        <p class="hint">
          Source {(item.out - item.in).toFixed(2)} s ÷ {Number(item.speed.toFixed(3))} = {itemDuration(
            item,
          ).toFixed(2)} s on the timeline{item.ramp ? ' (the average speed of the ramp)' : ''}
        </p>
        {#if item.speed > MAX_SPEED}
          <p class="hint">Faster than {MAX_SPEED}×, a clip plays without its sound.</p>
        {/if}
        <Why tool="speed" />
      </section>

      <section>
        <h3>Speed ramp <span class="syl">11.1</span></h3>
        <div class="prop-row">
          <label class="prop-check">
            <input
              type="checkbox"
              checked={!!item.ramp}
              onchange={(e) =>
                (actionError = e.currentTarget.checked
                  ? ramp(item, { to: item.speed * 2 <= 16 ? item.speed * 2 : item.speed / 2 })
                  : app.edit(setSpeedRamp(item.id, null)))}
            />
            Change speed smoothly
          </label>
        </div>
        {#if item.ramp}
          <div class="prop-row">
            <NumberField
              label="Start speed"
              value={item.ramp.from}
              unit="×"
              example="1"
              commit={(n) => ramp(item, { from: n })}
            />
            <NumberField
              label="End speed"
              value={item.ramp.to}
              unit="×"
              example="4"
              commit={(n) => ramp(item, { to: n })}
            />
          </div>
          <p class="hint">
            The speed glides from the start speed to the end speed. The clip’s own sound is not
            heard during a speed ramp.
          </p>
        {/if}
      </section>

      <section>
        <h3>Repeat <span class="syl">11.1</span></h3>
        <div class="prop-buttons" style:--n="2">
          <button
            title="Play the clip twice, one after the other"
            onclick={() => (actionError = app.edit(repeatClip(item.id, { times: 2 })))}
            >Repeat ×2</button
          >
          <button
            title="Play the clip three times, one after the other"
            onclick={() => (actionError = app.edit(repeatClip(item.id, { times: 3 })))}
            >Repeat ×3</button
          >
        </div>
        <div class="prop-row">
          <TimeField
            label="Loop to fill"
            value={itemDuration(item)}
            commit={(t) => app.edit(repeatClip(item.id, { fill: t }))}
          />
        </div>
        <p class="hint">
          Copies go right after the clip. Loop to fill: type how long it should play in all; the
          last copy is cut short.
        </p>
      </section>
      {@render turnAndFlip(item)}
    {/if}
    {#if item.type === 'video' && shows('audio')}
      <section>
        <h3>Clip sound <span class="syl">11.1</span></h3>
        <div class="prop-row">
          <label class="prop-check">
            <input
              type="checkbox"
              checked={item.muted}
              onchange={(e) =>
                (actionError = app.edit(setClipMuted(item.id, e.currentTarget.checked)))}
            />
            Remove sound
          </label>
        </div>
        {#if !item.muted}
          <div class="prop-row">
            <PercentField
              label="Volume"
              value={item.volume}
              commit={(v) => app.edit(setClipVolume(item.id, v))}
            />
          </div>
        {/if}
        <Why tool="clipSound" />
      </section>
      <section>
        <h3>Separate sound <span class="syl">11.1</span></h3>
        <div class="prop-buttons">
          <button onclick={() => separateSound(item.id)}>Separate sound onto an audio track</button>
        </div>
        {#if actionError}<p class="error" role="alert">{actionError}</p>{/if}
        <p class="hint">
          The sound becomes its own clip on the voiceover (or music) track, so it can be moved,
          trimmed or deleted without the picture.
        </p>
        <Why tool="separateSound" />
      </section>
    {/if}
    {#if item.type === 'image' && shows('clip')}
      <p class="hint pad">
        This picture shows for the duration above. Use the Effects tab for pan & zoom, fades and
        filters.
      </p>
      {@render turnAndFlip(item)}
    {/if}
    {#if item.type === 'title' && shows('text')}
      {#key item.id}<TextInspector {app} {item} />{/key}
    {/if}
    {#if shows('effects')}
      {#key item.id}
        <ClipLookInspector
          {app}
          {item}
          index={project.timeline.main.findIndex((m) => m.id === item.id)}
        />
      {/key}
    {/if}
  {/if}
</aside>

<style>
  .inspector {
    /* N16: the size is the panel slot's (App, PanelSlot.svelte). */
    flex: 1;
    min-width: 0;
    border-left: 1px solid var(--line);
    background: var(--bg-1);
    overflow: auto;
  }
  .empty {
    padding: 12px;
    color: var(--tx-3);
  }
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
  .thumb.text {
    background: var(--c-text);
    color: #241b00;
  }
  .who {
    min-width: 0;
  }
  .tabs {
    padding: 10px 12px 2px;
  }
  .tabs .seg > button {
    flex: 1;
  }
  .pad {
    padding: 4px 12px 12px;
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
  /* Turn, flip and speed buttons: even, in the property grid's button rows (props.css); the one
     chosen shown. */
  .prop-buttons button {
    font-size: 12px;
  }
  .prop-buttons button[aria-pressed='true'] {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .hint {
    color: var(--tx-3);
    font-size: 11.5px;
    margin: 8px 0 0;
  }
  .error {
    margin: 6px 0 0;
    color: var(--danger);
    font-size: 11.5px;
  }
</style>
