<script lang="ts">
  // SG87: a lower third (a panel picture and two lines of words) is moved, timed and faded as one:
  // tick the captions and items over the video that go with this one. Only those shown at the
  // same time are offered.
  import type { App } from '../app/app.ts';
  import { groupWith } from '../app/overlay-commands.ts';
  import { overlayDuration } from '../core/model/overlay.ts';
  import { fileNameOf } from '../core/project/relocate.ts';
  import type { Id } from '../core/model/types.ts';

  let { app, id }: { app: App; id: Id } = $props();
  const store = $derived(app.store);
  const project = $derived($store.history.present);
  let error: string | null = $state(null);

  /** Every caption, subtitle and item over the video, with its name and when it shows. */
  const items = $derived([
    ...project.timeline.text.map((t) => ({
      id: t.id,
      group: t.group,
      start: t.start,
      end: t.start + t.duration,
      name: `${t.kind === 'caption' ? 'Caption' : t.kind === 'subtitle' ? 'Subtitle' : 'Credits'}: ${t.text.split('\n')[0] || '(no words)'}`,
    })),
    ...(project.timeline.overlay ?? []).map((o) => ({
      id: o.id,
      group: o.group,
      start: o.start,
      end: o.start + overlayDuration(o),
      name:
        o.type === 'wave'
          ? 'Sound wave'
          : fileNameOf(project.media.find((m) => m.id === o.assetId)?.path ?? 'Missing file'),
    })),
  ]);
  const me = $derived(items.find((i) => i.id === id));
  /** Those shown for some of the same time, or already in its group. */
  const others = $derived(
    me
      ? items.filter(
          (i) =>
            i.id !== id &&
            ((me.group && i.group === me.group) || (i.start < me.end && me.start < i.end)),
        )
      : [],
  );
</script>

{#if me && others.length}
  <section class="group">
    <h3>Group <span class="syl">11.1</span></h3>
    <div class="list" role="group" aria-label="Moves with this">
      {#each others as other (other.id)}
        <label class="prop-check">
          <input
            type="checkbox"
            checked={!!me.group && other.group === me.group}
            onchange={(e) => (error = app.edit(groupWith(id, other.id, e.currentTarget.checked)))}
          />
          <span class="name">{other.name}</span>
        </label>
      {/each}
    </div>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <p class="hint">
      Ticked items move, change duration and fade with this one: a lower third’s panel and its words
      stay together.
    </p>
  </section>
{/if}

<style>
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
  .list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
