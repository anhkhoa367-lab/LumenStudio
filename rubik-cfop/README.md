# LUMEN STUDIO · Rubik CFOP Lab

A Vietnamese 3×3 CFOP lesson with an interactive cubie-based viewer.

## Files
- `index.html`, `style.css`: GitHub Pages tutorial page.
- `cube-player.js`: 3D cube renderer and OLL/PLL example playback.
- `audio-events.js`: timestamped Web Audio effects and custom audio loading.
- `audio-cues.js`: named sound-effect cue examples.
- `project.json`: project metadata.
- `Rubik_CFOP_Tutorial.mp4`: rendered lesson (delivered separately; upload it to this folder to activate the video player).

## Sound effect API
```js
sfx(2.5, "whoosh", 0.8);
sfx(4.0, "pop", 1.0);
sfx(7.5, "laser", 0.7);
```

Use the file picker to load a custom audio effect. Its filename (without extension) becomes the effect name during that browser session.

## Publish
The page path is `/LumenStudio/rubik-cfop/`. GitHub Pages serves this static page and the interactive cube. Upload the MP4 into the same folder if you want it to play directly from the hosted page.

## Full algorithm library
- `data/f2l.json`: 41 standard F2L cases.
- `data/oll.json`: 57 OLL cases.
- `data/pll.json`: 21 PLL cases.
- `algorithms.html`: searchable library with copy buttons and alternative algorithms where available.

Cross is planned intuitively from the scramble; it does not have a fixed case count like OLL or PLL.

## Video
The lesson MP4 is named `Rubik_CFOP_Tutorial.mp4`. Add that file to this folder to enable the embedded video player on GitHub Pages. The separate delivered MP4 is 1280×720, about 8 minutes 24 seconds, with Vietnamese narration and original audio.
