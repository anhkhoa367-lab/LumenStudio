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

## Scope
The lesson teaches Cross, intuitive F2L, 2-look OLL and 2-look PLL. It is not a complete 57-OLL / 21-PLL algorithm encyclopedia. The interactive cube shows the included example algorithms.
