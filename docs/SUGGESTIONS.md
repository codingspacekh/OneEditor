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
| 44 | **Video: captions cannot be copied, and a new one forgets the last style** | A 13-second reel has 15 captions; font, size, colour, place, look and entrance are set 15 times. *Duplicate*, and a new caption or subtitle that starts with the style of the last one of its kind, would do | Medium | Open |
| 45 | **Video: no subtitle files** | Subtitles cannot be loaded from or saved to SRT or VTT, so they are typed one by one, and a finished film cannot give YouTube its subtitles as a file | Medium | Open |
| 46 | **Video: *Lower under voiceover* only hears the Voiceover track** | When the speaker is in the video clip (an interview), the music is not lowered; it has to be done with *Volume changes*, or the sound separated first (`duckFilter` in `src/core/render/compile.ts` gets only track 1) | Small | Open |
| 47 | **Video: a caption can only be moved down, not across** | It cannot be put beside a logo inside a name bar; the name has to be drawn in Graphics (the text style has `down` but nothing for left and right) | Small | Open |
| 48 | **Video: a voiceover is added as music** | There is *Add music* but no *Add voiceover*: the sound goes to the Music track and is moved with *Track* afterwards | Small | Open |
| 49 | **Video: a clip over the video stands still** | A picture-in-picture or a logo has fades but no movement: no slide in, no grow | Medium | Open |
| 50 | **Video: no white balance** | *Colour correction* has brightness, contrast and saturation. A shot that is too blue or too yellow cannot be repaired; *Warmth* and *Tint* would do | Small | Open |
| 51 | **Video: speed changes in steps** | A speed ramp is made of split pieces; a smooth change inside one clip is not possible | Medium | Open |

## Not recommended for now

- **3D, SWF, a browser version**: outside the syllabus, or already ruled out in the README (§2, §7, §11.4).
- **Paid code signing**: the earlier decision stands; the install guide's *Run anyway* / *Open Anyway* steps are enough for a pilot.

## Still open, not features

Known limits from the trials (none stopped a paper being finished): a 24 fps GIF plays 4 % fast
(item 6); SWF and 3D are not supported. Proof that the coursebook and the papers can be done
without anything missing still needs the teacher's re-run of the papers' steps (M17a exit gate)
and the full phase 2 acceptance run on both OSes (M17 item 1).
