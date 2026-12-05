let pending;
export function loadYouTubePlayer() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const previous = window.onYouTubeIframeAPIReady;
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true; clearTimeout(timeout);
      window.onYouTubeIframeAPIReady = previous;
      if (error) { script.remove(); pending = undefined; reject(error); }
      else resolve(window.YT);
    };
    const timeout = setTimeout(() => finish(new Error('The video player did not load.')), 15000);
    window.onYouTubeIframeAPIReady = () => { finish(); previous?.(); };
    script.src = 'https://www.youtube.com/iframe_api'; script.async = true;
    script.referrerPolicy = 'origin';
    script.onerror = () => finish(new Error('The video player could not be reached.'));
    document.head.appendChild(script);
  });
  return pending;
}

// Track continuous playback instead of treating a seek to the ending as a view.
export function playbackTracker(clock = () => performance.now()) {
  let furthest = 0, last = clock(), playing = false;
  return (player, state, preventSkip = true) => {
    const now = clock(), elapsed = Math.max(0, (now - last) / 1000); last = now;
    const duration = player.getDuration(), position = player.getCurrentTime();
    const speed = player.getPlaybackRate?.() || 1;
    const allowance = (playing ? elapsed * speed : 0) + .5;
    if (Number.isFinite(position) && position >= 0) {
      if (position <= furthest + allowance) furthest = Math.max(furthest, position);
      else if (preventSkip) player.seekTo(furthest, true);
    }
    playing = state === 1;
    const validDuration = Number.isFinite(duration) && duration > 0;
    return { percent: validDuration ? Math.min(100, Math.floor(furthest / duration * 100)) : 0,
      completed: state === 0 && validDuration && furthest >= duration - .5 && furthest > 0 };
  };
}
