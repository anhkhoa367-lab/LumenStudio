// Add named sound cues at any timestamp in a scene/video timeline.
// API is provided by audio-events.js: sfx(secondsFromNow, name, gain).
const audioCues = [
  { time: 2.5, name: "whoosh", gain: 0.8, note: "section transition" },
  { time: 4.0, name: "pop", gain: 1.0, note: "algorithm label appears" },
  { time: 7.5, name: "laser", gain: 0.7, note: "custom audio file example" }
];
// Example: audioCues.forEach(cue => sfx(cue.time, cue.name, cue.gain));