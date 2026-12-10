const PING_URL = new URL("../audio/ping.mp3", import.meta.url);
const audioByWindow = new WeakMap();

function getSonarAudio(animationWindow) {
  const Audio = animationWindow.Audio;
  if (!Audio) return undefined;

  let audio = audioByWindow.get(animationWindow);
  if (!audio) {
    audio = new Audio(PING_URL.href);
    audio.preload = "auto";
    audioByWindow.set(animationWindow, audio);
    audio.load();
  }
  return audio;
}

export function preloadSonarPing(animationWindow = globalThis) {
  getSonarAudio(animationWindow);
}

export function playSonarPing(animationWindow = globalThis) {
  const audio = getSonarAudio(animationWindow);
  if (!audio) {
    console.error("Audio playback is not supported in this browser.");
    return undefined;
  }

  audio.loop = false;
  audio.playbackRate = 1.11;
  audio.currentTime = 0;
  audio.play().catch((error) => {
    console.error("Could not play sonar audio.", error);
  });

  return () => {
    audio.loop = false;
    audio.pause();
    audio.currentTime = 0;
  };
}
