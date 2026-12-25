<svelte:options namespace="svg" />

<script lang="ts">
  // SG54, SG69: guides drawn over the canvas while editing, never exported: where a print is cut
  // (the bleed taken off each edge), and the safe zones of a phone video's cover (the parts the
  // apps' own buttons and captions cover, shaded).
  import type { Stage } from '../../core/animation/types.ts';
  import { safeZones } from '../../core/graphics/safe-zones.ts';

  let { stage, bleed, zones }: { stage: Stage; bleed: number; zones: boolean } = $props();
  const shown = $derived(zones ? safeZones(stage.width, stage.height) : null);
</script>

{#if bleed > 0}
  <rect
    class="trim"
    role="img"
    aria-label="Trim line: the print is cut here"
    x={bleed}
    y={bleed}
    width={Math.max(0, stage.width - 2 * bleed)}
    height={Math.max(0, stage.height - 2 * bleed)}
    vector-effect="non-scaling-stroke"
  />
{/if}
{#if shown}
  <g class="zones" role="img" aria-label="Safe zones: keep words and faces in the clear box">
    {#each shown.covered as z, i (i)}
      <rect class="covered" x={z.x} y={z.y} width={z.width} height={z.height} />
    {/each}
    <rect
      class="safe"
      x={shown.safe.x}
      y={shown.safe.y}
      width={shown.safe.width}
      height={shown.safe.height}
      vector-effect="non-scaling-stroke"
    />
  </g>
{/if}

<style>
  rect,
  g {
    pointer-events: none;
  }
  .trim {
    fill: none;
    stroke: #e8590c;
    stroke-width: 1;
    stroke-dasharray: 6 4;
  }
  .covered {
    fill: rgba(232, 89, 12, 0.18);
  }
  .safe {
    fill: none;
    stroke: #e8590c;
    stroke-width: 1;
    stroke-dasharray: 3 3;
  }
</style>
