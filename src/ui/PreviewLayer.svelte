<script lang="ts">
  // One picture in the preview: a playing proxy, a still or a colour, with its look — filters
  // as a CSS filter, pan & zoom as a CSS transform, a fade as a black or white layer on top.
  // V19: a turned clip is turned in a box of its turned shape, so it fits as in the export.
  // A clip of another shape fills the frame as the project says (black bars, crop or stretch).
  import type { PreviewFrame } from '../app/preview.ts';
  import type { ProjectSettings } from '../core/model/types.ts';

  let {
    frame,
    playing,
    fit = 'letterbox',
  }: {
    frame: Exclude<PreviewFrame, { kind: 'empty' }>;
    playing: boolean;
    fit?: ProjectSettings['fit'];
  } = $props();
  /** What fitFilter (core/render/filters.ts) does in the export, in CSS. */
  const objectFit = $derived({ letterbox: 'contain', crop: 'cover', stretch: 'fill' }[fit]);
  let video: HTMLVideoElement | undefined = $state();

  const look = $derived(frame.look);
  const turn = $derived(frame.turn);
  /** SG80: Crop to fill with pan & zoom: the picture is kept whole, as big as it covers the frame. */
  const cover = $derived(frame.cover);
  const view = $derived(look?.view);
  // The point (x, y) of the picture goes to the middle of the screen, then it is enlarged.
  const transform = $derived(
    view
      ? `scale(${view.zoom}) translate(${(0.5 - view.x) * 100}%, ${(0.5 - view.y) * 100}%)`
      : null,
  );

  // Keep the <video> on the right moment of the right clip.
  $effect(() => {
    if (!video || frame.kind !== 'video') return;
    video.playbackRate = frame.rate;
    video.volume = frame.volume;
    video.muted = frame.volume === 0;
    if (!playing || Math.abs(video.currentTime - frame.mediaTime) > 0.3)
      video.currentTime = frame.mediaTime;
    if (playing) void video.play().catch(() => {});
    else video.pause();
  });
</script>

{#if look?.balance?.length}
  <!-- SG50: the white balance's colour matrices, which the CSS filter points to. -->
  <svg class="defs" aria-hidden="true">
    <defs>
      {#each look.balance as b (b.id)}
        <filter id={b.id} color-interpolation-filters="sRGB">
          <feColorMatrix type="matrix" values={b.values} />
        </filter>
      {/each}
    </defs>
  </svg>
{/if}
<div class="layer" style:filter={look?.filter || null}>
  <div class="view" class:cover style:transform>
    {#if frame.kind === 'video'}
      <!-- The student's own clip in a live preview: a captions track does not apply here.
           The student's captions and subtitles are drawn on the canvas on top. -->
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        bind:this={video}
        src={frame.src}
        preload="auto"
        class:turned={turn || cover}
        style:object-fit={cover ? 'fill' : objectFit}
        style:width={cover?.width ?? turn?.width}
        style:height={cover?.height ?? turn?.height}
        style:transform={turn?.transform}
      ></video>
    {:else if frame.kind === 'image'}
      <img
        src={frame.src}
        alt=""
        class:turned={turn || cover}
        style:object-fit={cover ? 'fill' : objectFit}
        style:width={cover?.width ?? turn?.width}
        style:height={cover?.height ?? turn?.height}
        style:transform={turn?.transform}
      />
    {:else if frame.kind === 'colour'}
      <div class="fill" style:background={frame.colour}></div>
    {:else}
      <p>Preparing preview… {Math.round(frame.progress * 100)} %</p>
    {/if}
  </div>
  {#if look?.fade}
    <div class="fade" style:background={look.fade.colour} style:opacity={look.fade.amount}></div>
  {/if}
</div>

<style>
  .layer,
  .view,
  .fade {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .fade {
    pointer-events: none;
  }
  video,
  img,
  .fill {
    width: 100%;
    height: 100%;
  }
  /* SG80: the whole covering picture moves under the frame (the layer still cuts it off). */
  .view.cover {
    overflow: visible;
  }
  .defs {
    position: absolute;
    width: 0;
    height: 0;
  }
  /* A quarter-turned box is larger than the frame one way: it keeps its size, centred. */
  .turned {
    flex: none;
  }
</style>
