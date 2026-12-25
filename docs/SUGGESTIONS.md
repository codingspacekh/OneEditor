# Feature suggestions

Suggestions made on 2026-11-05, before the v1.5.0 pilot, after the 15 past 9626/04 papers were
done in the app (`acceptance/M17.md`) and the gaps they showed were built (`acceptance/M17a.md`).
Kept for reference: what was done, what waits for the pilot's feedback, and what was ruled out.

Each item says where the idea came from: **from the papers** or **from the trials** (evidence), or
**judgement** (a reasoned guess about the pilot).

## Before the pilot — done (M17a step 12, 2026-11-05)

| # | Suggestion | Why | Status |
|---|---|---|---|
| 1 | **Help ▸ Report a Problem…** — a log of errors, failed jobs, crashes and menu commands; the report (version, computer, what happened) saved as a text file for the teacher. Nothing sent anywhere | *Judgement:* the pilot is the first time students use the app without the maintainer there; the app kept no log, so "it didn't work" was all a teacher could pass on | ✅ Done (README P9) |
| 2 | **Exam file names** — *File ▸ Candidate Details…* (centre number, candidate number, name) once; every Save and Export box then suggests `<name>_<centre>_<candidate>` | *From the papers:* every paper asks for e.g. `Gas_ZZ999_9999`, `TTTVideo_ZZ999_9999`; a wrong name can cost marks | ✅ Done (README P8) |
| 3 | **Group opacity** — a see-through group faded as one picture, not each part, so overlaps are no darker | *From the trials:* open bug of the M/J/26 Gas task (the cloud needed a workaround) | ✅ Done |

## After the pilot, before v2.0 — decide with the teacher's feedback

| # | Suggestion | Why | Size |
|---|---|---|---|
| 4 | **Sound in animations** (✅ done 2026-11-06, README AN28) — a sound track on the animation timeline, so an animation's MP4 can have sound. Today: export, *Send to Video mode*, add the music there | *Judgement:* none of the 15 papers asked for it, but Adobe Animate (the coursebook's software) can do it, and a paper asking for "the animation with this sound" would need the clumsy route | Medium |
| 5 | **File ▸ Open Recent** | *Judgement:* in an exam students reopen the same work many times; it is missing now | Small |
| 6 | **A GIF frame-rate note** — exporting a 24 fps animation as GIF says it will play at 25 fps and offers 25 fps | *From the trials:* open limit (a GIF stores frame times in hundredths of a second; 24 fps plays about 4 % fast) | Small |
| 7 | **More past papers first** — run another batch (other years, Oct/Nov sessions) through the app as a student would, then decide what to build | *From the trials:* the first 15 papers found 8 missing features; this is the cheapest way to find the next gaps before students do | — |
| 8 | **Text drawn as shapes in animations** — letters drawn from the bundled font files as paths, so text is identical on Windows and macOS | *From CI (2026-11-05):* each OS's font engine smooths letter edges a little differently (same font, size and place; 25–27 dB in the text, 56–59 dB elsewhere). Only worth it if teachers notice | Large |

## Gaps a later paper might show (2026-11-06)

Suggested after both benchmarks (2017–2021 and 2022–2026, all three components) were done, by
checking every syllabus line (11.1, 11.2, 20.1) and the gaps the benchmarks left open. Every
syllabus line has a screen; these are ways a paper could word a task that the app does only
slowly, or not at all. The maintainer chose to build the small ones first; items 9–18 were done on 2026-11-06 (`acceptance/M17a.md`).

| # | Suggestion | Why | Size | Status |
|---|---|---|---|---|
| 9 | **Animation: play once and stop** (GIF and web page) | *Syllabus 20.1:* "looping or stopping animations"; *papers:* March 2019 "should then stop". GIFs and the web page always looped | Small | ✅ Done |
| 10 | **Animation: select the same colour** after *Trace bitmap* | *Papers:* March 2021 (1676 traced shapes) | Small | ✅ Done |
| 11 | **Animation: a font size typed in Properties grows from the centre** | *Papers:* most; x and y had to be keyed too | Small | ✗ Withdrawn: the workbook keys sizes at fixed x, y (WB Task 1.1); *Zoom in* grows words in place |
| 12 | **Animation: skew** | *Papers:* June 2021 shield "turned sideways" | Small | ✅ Done |
| 13 | **Animation: outline widths scale with a resized group** | *Papers:* June 2020 meter redrawn smaller | Small | ✅ Done |
| 14 | **Animation: crop a picture, make a colour see-through** | *Papers:* Nov 2019 pearl (a mask was the workaround) | Small | ✅ Done |
| 15 | **Video: add a clip at the playhead; the project's size from a clip** | *From the trials:* a new clip always went at the end; the size had to be typed | Small | ✅ Done |
| 16 | **Video: turn or flip a clip** | *Judgement:* phone footage filmed sideways | Small | ✅ Done |
| 17 | **Audio: 8-bit WAV** | *Syllabus 11.2:* sampling resolution; "8 kHz, 8-bit mono for a telephone" is a natural question | Small | ✅ Done |
| 18 | **Audio: Change tempo** (length changes, pitch kept) and **Reverse** | *Judgement:* Audacity effects the coursebooks show; "speed up the speech without it sounding squeaky" | Small | ✅ Done |
| 19 | **Animation: text along a curve** | *Papers:* June 2017, Nov 2017, June 2018, March 2021 (each letter placed by hand) | Medium | ✅ Done |
| 20 | **Animation: turn about a chosen point** (pivot) | *Papers:* June 2020 needle; clock hands, windmills, pendulums | Medium | ✅ Done |
| 21 | **Video: a picture or video over the video** (logo in a corner, picture-in-picture) | *Judgement:* "inserting a still image" worded as a logo over the video | Medium–large | ✅ Done |
| 22 | **Animation: gradients with three or more colours; a radial centre that moves** | *Papers:* June 2018, June 2020, June 2021 | Small–medium | ✅ Done |
| 23 | **Animation: export at another size, as AVI/MOV, or a range of frames** | *Papers:* March 2019, June 2019, June 2020 | Small–medium | ✅ Done |
| 24 | **Video: volume changes inside one music clip; sound effects that overlap** | *Judgement* and a benchmark note | Medium | ✅ Done |
| 25 | **Audio: a volume change across a selection; remove silences** | *Judgement* | Medium | ✅ Done |

Sound in animations (item 4) is also named by syllabus 20.1 ("secondary components: sound"); it was built with items 19–25 on 2026-11-06 (README AN28). Only item 8 (text drawn as shapes) is left of the feature list.

## Found while writing the lesson guides (2026-12-23) — fixed the same day

Found by following the lesson guides click by click in the real app (1.6.1): 26–29 with "Graphics in
OneEditor", 30–38 with "Sound and video in OneEditor". All are fixed after 1.6.1 (not in a release
yet); since the guides' Parts 5 and 6 (2026-12-23) their text describes the fixed app.

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 26 | **A text box measured before its font has loaded** (Graphics and Animation) | The first use of a font: `textBox` in `src/ui/animation/measure.ts` measures with the fallback font and never measures again, so the box is too narrow and *Align* puts the words off centre (Poppins Bold: W 348.50 after choosing it and still 3 s later; 417.91 once the size is typed again). Workaround in the guide: type Size last | Small | ✅ Done: measured again when the font has loaded, in the same undo step (`fit-text.ts`) |
| 27 | **Step and repeat: the "Why use this?" box covers *Make copies*** | It opens when Tab reaches it, over the button the student wants next | Small | ✅ Done: it opens on hover, click, Enter or Space, no longer when Tab passes over it |
| 28 | **Grid spacing cannot be changed** | The grid can only be shown or hidden | Small | ✅ Done: *Grid spacing* in View options, 2–1000 px, in the image's units in Graphics |
| 29 | **Rulers, grid and snap are not in the View menu** | They are only in the tool strip's View options button | Small | ✅ Done: View ▸ Rulers, Grid, Snap |
| 30 | **Snapshot late in a video is very slow** | At 28 s it took more than 60 s, at 5 s about 4–5 s. `src/core/render/compile.ts` (the `frameAt` branch, `-map [snap] -update 1 -an`): FFmpeg repeats the frame for all the time before it. With `-fps_mode passthrough` before `-update` the same command took 2.8 s and gave the right picture (tried outside the app). The dialog also shows no progress | Small | ✅ Done: `-fps_mode passthrough`; a snapshot near 58 s takes seconds; the box says *Saving the picture…* |
| 31 | **A vertical project exports small by default** | A 1080 × 1920 project opens the Export box at 608 × 1080: the *Internet / YouTube* preset limits the height to 1080 (`presetSettings` in `src/core/render/formats.ts`). Limit the shorter side instead; *Blu-ray* and the *Mobile* presets also assume a wide picture | Small | ✅ Done: the shorter side is limited to 1080 (YouTube, Blu-ray), the longer to 960 / 640 (Mobile); the sizes offered too |
| 32 | **Audio: Echo and Reverb stop dead at a clip's end** | Effects work clip by clip, and *Insert silence* makes the silence a clip of its own, so the echo never sounds in it (measured: true silence). Workaround in the guide: *Mix and render* first. *Delay…* has "Make the sound longer for the last echoes"; *Echo…* has no such choice | Medium | ✅ Done: clips that touch are one sound to Echo, Delay and Reverb; Echo has *Make the sound longer*; the note says when echoes are cut off |
| 33 | **Audio: Insert silence replaces a selection without saying so** | With a range selected, the words in it are lost; with a cursor, time is inserted. The box only says "Applies to 6.80 – 8.25 s". Say *Replaces* or *Inserts* in the box | Small | ✅ Done: *Replaces …* or *Inserts at the cursor …*, with what happens to the sound |
| 34 | **Video: only one thing at a time over the video** | A logo cannot stay in the corner while a picture-in-picture plays (`src/core/model/overlay.ts` refuses the overlap). A second overlay track would do | Medium | ✅ Done: two at once, on two rows, with *Put behind* / *Bring in front of* |
| 35 | **Video: the *Over the video* track heading is cut off** | "Logo · picture-in-picture" wraps to three lines in a one-line row, at 1100 and at 1440 px wide | Small | ✅ Done: "Logo · PiP", on one line |
| 36 | **Export audio: the bit-rate buttons wrap** | "128 / kbps" on two lines, touching the frame; *M4A (MP4a)* and *OGG (Vorbis)* too | Small | ✅ Done: numbers under *Bit rate (kbps)*, format names on one line |
| 37 | **Export video: the codec line names sound when there is none** | After *Remove sound* it still says "AAC sound · 6221 + 192 kbit/s"; the size estimate itself is right | Small | ✅ Done: the codec and bit rate of the picture only |
| 38 | **Small ones** | The button *Show for the whole video* is cut off at 1100 px; pan (L – R) has a slider but no box for an exact number; a subtitle "below the title" needs empty lines typed first | Small | ✅ Done: the button has the full width; boxes for pan and gain; *Move down* (%) under a text's Position |

## Found while writing the guides' Parts 5 and 6 (2026-12-23) — fixed 2026-12-24

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 39 | **A layer mask cannot be painted on** (Graphics) | *Add mask* says "Paint on it to hide parts", and `painting.ts`, `pixel-ops.ts`, `retouch.ts` and `AdjustmentDialog.svelte` all handle a mask, but nothing in `src` ever sets `editingMask` to true (only the tests do): the Layers panel needs a control for it. *Layer Mask from Selection* works, and is what the guide teaches | Small | ✅ Done: *Paint on mask* in the Layers panel, on at once for a new empty mask; off again for another layer or when the mask goes |
| 40 | **Video: the preview shows black bars with *Crop to fill*** (and *Stretch*) | The export is right, the preview is not: `object-fit: contain` in `src/ui/PreviewLayer.svelte` whatever `settings.fit` is. The guide warns students | Small | ✅ Done: the preview crops or stretches as the export does |
| 41 | **Video: *Go to the start* leaves the timeline scrolled** | With the timeline zoomed in and scrolled right, the playhead goes to 0 out of sight | Small | ✅ Done: the timeline follows the playhead when it goes out of sight; Audio's *Skip to start* too |
| 42 | **Graphics: Ungroup selects nothing** | The parts must be selected again one by one to recolour them; other programs leave them selected | Small | ✅ Done: the parts stay selected (Animation too) |
| 43 | **Ctrl shortcuts do nothing after a button or a box** (Graphics, Animation) | After a click on *Ungroup*, or a colour typed, *Ctrl + G* and *Ctrl + D* were ignored until the canvas was clicked | Small | ✅ Done: they work after a button; in a one-line box Group and Ungroup do too, the value put in first (*Ctrl + D* stays the box’s own) |

## Found while writing the guides' Parts 7 and 8 (2026-12-24) — open

From the professional editing examples (rough cut, B-roll, subtitles, reels, speed ramps, colour,
client films). Nothing stopped an example from being finished; the first two cost the most time.

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 44 | **Video: captions cannot be copied, and a new one forgets the last style** | A 13-second reel has 15 captions; font, size, colour, place, look and entrance are set 15 times. *Duplicate*, and a new caption or subtitle that starts with the style of the last one of its kind, would do | Medium | Fixed |
| 45 | **Video: no subtitle files** | Subtitles cannot be loaded from or saved to SRT or VTT, so they are typed one by one, and a finished film cannot give YouTube its subtitles as a file | Medium | Fixed |
| 46 | **Video: *Lower under voiceover* only hears the Voiceover track** | When the speaker is in the video clip (an interview), the music is not lowered; it has to be done with *Volume changes*, or the sound separated first (`duckFilter` in `src/core/render/compile.ts` gets only track 1) | Small | Fixed |
| 47 | **Video: a caption can only be moved down, not across** | It cannot be put beside a logo inside a name bar; the name has to be drawn in Graphics (the text style has `down` but nothing for left and right) | Small | Fixed |
| 48 | **Video: a voiceover is added as music** | There is *Add music* but no *Add voiceover*: the sound goes to the Music track and is moved with *Track* afterwards | Small | Fixed |
| 49 | **Video: a clip over the video stands still** | A picture-in-picture or a logo has fades but no movement: no slide in, no grow | Medium | Fixed |
| 50 | **Video: no white balance** | *Colour correction* has brightness, contrast and saturation. A shot that is too blue or too yellow cannot be repaired; *Warmth* and *Tint* would do | Small | Fixed |
| 51 | **Video: speed changes in steps** | A speed ramp is made of split pieces; a smooth change inside one clip is not possible | Medium | Fixed |

## Found while writing the Graphics guide's Part 8 (2026-12-24) — open

From the five more client jobs (a menu for print, an app icon in every size, an old photo restored, a
carousel with a chart, a festival poster). Every example was finished; these cost time or needed a
work-around.

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 52 | **Graphics: a drag can go wrong while the app is still busy** | Twice in the replays, just after many Heal clicks on a 1900 × 1300 photo: one Clone stamp stroke smeared a long diagonal band across the picture, and one Rectangle select ended 44 px short. Waiting a moment before the drag avoided it; not yet reproduced on purpose | Medium | Fixed (likely causes: a lost release ends the drag at its last point; a new press never continues the old stroke; the marquee ends where the button is let go. Not reproduced on purpose) |
| 53 | **Graphics: no spot heal** | Restoring an old photo means Alt+clicking a clean source before each of 34 dust specks, and choosing it so it is not on a scratch. A heal that takes its pixels from round the spot by itself would do most of it | Medium | Fixed |
| 54 | **Graphics: the PDF knows nothing of bleed** | A print file with 3 mm bleed is made by hand: a canvas 6 mm larger, guides on a template layer, crop marks drawn as rectangles (17.7). A bleed amount in *Image settings*, giving the PDF a trim box and optional crop marks, would do. Also: a 216 × 303 mm canvas gives a 215.9 × 303.0 mm PDF page | Medium | Fixed |
| 55 | **Graphics: no round line ends** | Lines and paths have no cap or join setting, so a tick with round ends is built from two turned rounded rectangles and *Union* | Small | Fixed |
| 56 | **Graphics: one size per export** | An app icon at 1024, 512, 180 and 48 px is four exports; a list of widths (one file each) would do | Small | Fixed |
| 57 | **Graphics: no paste in place in the Edit menu** | It exists (*Ctrl + Shift + V* and *Curves and copies ▸ Paste in place*), but a student looking in *Edit* does not find it | Small | Fixed |

## Found while writing the Graphics guide's Part 9 (2026-12-24) — open

From the ten design jobs (a logo system, an A5 flyer, a flat-vector artwork, business and student cards, an
ad in two sizes, a T-shirt print with a mock-up, a sticker sheet, an invitation, an announcement in two
formats, channel art). Every example was finished; these cost time or needed a work-around. Not fixed yet,
as asked: kept for a later fix.

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 58 | **Graphics: a cut-out shape resized by typing W and H loses its holes' places** | A logo mark (a 220 px circle with mountains, a sun and a lake cut out) typed to W 150, H 150: the outline is right, but the holes shrink about twice as much (×0.47, not ×0.68) and move towards the top left. The same inside a group. Work-around in 20.1: draw the mark at the size it is used | Medium | Fixed |
| 59 | **Graphics: a placed photo forgets its original** | *Pixel layer ▸ Apply* at W 1660 resamples the layer; typing W 2000 later only stretches that copy (soft, and the part off the canvas is gone). An ad adapted to a second size (20.5) has to delete the photo and add the file again. A linked or "smart" picture that is always resampled from the file would do | Medium | Fixed (not yet for a layer with a mask, or for selected pixels) |
| 60 | **Graphics: Canvas size's New area colour fills the whole background** | A cream 1080 × 1350 post made taller with New area #1D3557 turned navy all over, and its navy headline vanished; the colour should go only into the added strip. Work-around in 20.9: keep the new area the background colour and draw the strip as a rectangle | Medium | Fixed |
| 61 | **Graphics: copies share their originals' names** | *Paste in place* of a group, then *Ungroup*: the parts are called Mark, Name and Tagline like the originals inside the first group. *Cut out* with three stripes leaves three pieces all called "Sun bottom 2". Elsewhere copies are numbered (Counter 2, Counter 3), which the Layers panel's Select buttons rely on | Small | Fixed |
| 62 | **Graphics: outline width in points to one decimal** | 0.75 pt, a common fine rule in print, is not kept: the field rounds it to one decimal (the replay's check of 0.75 failed); 1 pt was used in 20.4 | Small | Fixed |

## Found while writing Part 10's Graphics projects (2026-12-25) — open

From the ten effect, social media and classroom jobs (a text-effects sheet, a thumbnail, a story with a poll, a
seamless carousel, an infographic, a duotone quote card, a comic meme, photo effects with a before/after,
flashcards, video covers). Every example was finished; these cost time or needed a work-around. Not fixed yet:
kept for a later fix. (Rows 80 and up are the video half's.)

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 63 | **Graphics: Union that does nothing says nothing** | A speech bubble: an ellipse and a triangle tail (Rotation 200) whose wide end only just reached the ellipse. *Union* left two objects, the tail renamed "Bubble body 2", both still selected, so the *Name* box was gone; no message said the shapes did not overlap. Work-around in 21.7: push the tail well into the ellipse | Small | Fixed |
| 64 | **Graphics: some fonts draw outside their text box** | Anton at 250 px: the box is Y 1238–1538, the letters 1215–1435 (23 px above the box, 100 px of empty box below). Placing by Y and H, and the selection box, are off by that much; a cover's number at Y 250 was cut by a crop at Y 240. Righteous and Poppins stay inside. Work-around in 21.1 and 21.10: move the text down by eye | Small | Fixed |
| 65 | **Graphics: copies of copies get two numbers** | A row of 20 dots (Dot, Dot 2 … Dot 20) copied down by *Step and repeat* gives "Dot 20 11", "Dot 19 7" and so on; the names are long and a second repeat cannot be selected by name in the Layers panel. Related to 61 | Small | Fixed |
| 66 | **Graphics: no export of a part of the canvas** | A seamless four-slide carousel (one 4320 × 1350 canvas) is cut into slides by *Canvas size* with Left 0/1080/2160/3240, *Export*, *Undo*, four times (21.4). Slices, or "export this rectangle", would do; the same for covers checked at a 3:4 crop | Medium | Fixed |

From the eight brand-kit jobs for the video half (21.11–21.18: a logo set, lower thirds, end screens, a thumbnail and
a cover, recipe overlays, a sports pack, a podcast cover, stickers). Every file was exported at its size; these cost
time or fell short. Not fixed yet: kept for a later fix. (Rows 70–79 are free for more Graphics rows.)

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 67 | **Graphics: no hand-drawn outline** | A sticker arrow "in a hand-drawn style" (21.18) came out clean: *Stroke ▸ Style* has only Solid, Dashed and Dotted. A rough or wobbly style, or a brush stroke turned into a shape, would do | Small | Fixed |
| 68 | **Graphics: one design, several numbered files** | Four step badges (Step_1 … Step_4, 21.15) are made by changing the words, centring the number again and exporting, four times. A list of values for one text (one file each), like the list of widths in 56, would do | Small | Fixed |
| 69 | **Graphics: no safe-zone guide for phone videos** | A 9:16 cover's top and bottom zones (0–167 and 1053–1280 px) are drawn as see-through rectangles on a guide layer and hidden before export (21.14; also 21.3 and 21.10). *View ▸ Safe zones* for TikTok, Reels and Shorts would do. Because of 58, the logo mark with its cut-out play button was also built again shape by shape at each of its four sizes (21.11, 21.13) | Small | Fixed |

From the ten Part 10 video jobs (B-roll interview, six transitions, vertical reels, a subtitled explainer, five lower
thirds, an effects lab, picture-in-picture, a quiz short, a night-sky film). Every job was finished; these cost time
or needed a work-around. Not fixed yet: kept for a later fix.

| # | What | How it shows | Size | State |
|---|---|---|---|---|
| 80 | **Video: in a vertical project, Pan and zoom cannot reach the sides** | Project 720 × 1280 with *Crop to fill*: the crop happens before pan and zoom, so pan and zoom moves only inside the middle strip of a wide clip. An astronaut at x ≈ 0.72 of Station_sleep could not be framed (22.6). Work-around: choose shots with the action in the middle; the guide teaches it | Medium | Fixed (when the clip's size is known and it is not turned a quarter; otherwise as before) |
| 81 | **Video: an overlay that does not fit says nothing** | *Put … over the video at the playhead* when both lanes are busy there adds nothing and shows no message; the next settings typed then change the overlay that is still selected (a 30 s Koch_lab added at 0:00 moved Artemis_rollout to 21.9 in 22.1). Work-around: move the playhead to the overlay's start first | Small | Fixed |
| 82 | **Video: text moves down but not across** | A place name inside the kit's location tag (the pill starts at x 130) needs 14 non-breaking spaces before the word, because text has only nine places and *Move down*; the speaker names and lower-third lines line up only by luck of the 5 % margin (22.4, 22.1). A *Move right* (%), like *Move down*, or dragging text on the preview, would do | Small | Fixed |
| 83 | **Video: a picture over the video has one margin for both edges** | The sticker arrow that points at the cat (22.9) and the B-roll box inside the audiogram's clear area (22.6) were placed by trying margins: the margin moves a picture in from both edges at once. Separate across and down offsets (or dragging the overlay on the preview) would let a sticker point at a spot | Medium | Fixed |
| 84 | **Video: no loop or repeat for a short clip** | Clips of 2 s fill a 4 s move only by adding them twice and trimming both (22.10, four moves). *Repeat* (×2, ×3) on a clip, or *Loop to fill*, would do | Small | Fixed |
| 85 | **Video: speed stops at 4×** | A 55 s time-lapse of a city becomes 13.75 s at most (22.8); time-lapse makers often want 8× or 16×. A higher limit for clips with no sound (or with the sound removed) would do | Small | Fixed |
| 86 | **Video: no sound wave for an audiogram** | A podcast clip (22.6) shows stock footage of a waveform; podcast apps draw a moving wave of the voice itself. *Over the video ▸ Sound wave* of a sound track (colour, width, place) would do | Medium | Fixed (the preview draws 24 bars from the stored peaks; the export uses FFmpeg showwaves) |
| 87 | **Video: a lower third is three separate items** | The kit's panel PNG and its two captions are moved, timed and faded one by one (22.1, 22.3, 22.5, 22.4 three times). Grouping them, or saving them as a reusable title with blanks for the words, would do | Medium | Partly fixed (Moves with this: grouped items share start, length and fades; not their place) |

## Not recommended for now

- **3D, SWF, a browser version**: outside the syllabus, or already ruled out in the README (§2, §7, §11.4).
- **Paid code signing**: the earlier decision stands; the install guide's *Run anyway* / *Open Anyway* steps are enough for a pilot.

## Still open, not features

Known limits from the trials (none stopped a paper being finished): a 24 fps GIF plays 4 % fast
(item 6); SWF and 3D are not supported. Proof that the coursebook and the papers can be done
without anything missing still needs the teacher's re-run of the papers' steps (M17a exit gate)
and the full phase 2 acceptance run on both OSes (M17 item 1).
