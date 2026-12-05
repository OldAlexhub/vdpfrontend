import { useEffect, useRef, useState } from 'react';
import { loadYouTubePlayer, playbackTracker } from './youtubePlayer';

export default function ContractIntroVideo({ policy, onContinue }) {
  const container = useRef(null);
  const [attempt, setAttempt] = useState(0), [phase, setPhase] = useState('loading'), [percent, setPercent] = useState(0);
  useEffect(() => {
    if (!policy.videoId || policy.unavailable) { setPhase('error'); return; }
    let disposed = false, finished = false, player, interval;
    setPhase('loading'); setPercent(0);
    const track = playbackTracker();
    const timeout = setTimeout(() => { if (!disposed) setPhase('error'); }, 20000);
    const sample = (state) => {
      if (disposed || finished || !player?.getCurrentTime) return;
      const progress = track(player, state, policy.required);
      setPercent(progress.percent);
      if (progress.completed) { finished = true; clearInterval(interval); setPhase('completed'); }
      else if (state === 1) setPhase('playing');
      else if (state === 2) setPhase('paused');
    };
    loadYouTubePlayer().then((YT) => {
      if (disposed) return;
      const iframe = document.createElement('iframe');
      iframe.title = 'Contract introduction video';
      iframe.src = `https://www.youtube-nocookie.com/embed/${policy.videoId}?enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(window.location.origin)}`;
      iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      // YouTube needs the site origin. Never send the private signing-link path.
      iframe.setAttribute('referrerpolicy', 'origin'); iframe.allowFullscreen = true;
      container.current.appendChild(iframe);
      player = new YT.Player(iframe, { events: {
        onReady: () => { if (disposed) return; clearTimeout(timeout); setPhase('ready'); interval = setInterval(() => sample(player.getPlayerState()), 500); },
        onStateChange: (event) => sample(event.data),
        onError: () => { if (!disposed) { clearTimeout(timeout); clearInterval(interval); setPhase('error'); } },
      } });
    }).catch(() => { if (!disposed) { clearTimeout(timeout); setPhase('error'); } });
    const host = container.current;
    return () => { disposed = true; clearTimeout(timeout); clearInterval(interval); player?.destroy(); host?.replaceChildren(); };
  }, [policy.videoId, policy.required, policy.unavailable, attempt]);

  const complete = phase === 'completed';
  return <section className="contract-intro" aria-label="Contract introduction">
    <span className="section-kicker">BEFORE YOU SIGN</span><h2>Watch the introduction</h2>
    <p>{policy.required ? 'Please watch this video to the end before signing.' : 'Watch this introduction or continue to your documents.'} One viewing covers the service agreement and Schedule A in this signing session.</p>
    <div className="contract-intro-player" ref={container} />
    {phase === 'loading' && <p role="status">Loading the video…</p>}
    {phase === 'ready' && <p>Press play to begin. You can pause and resume.</p>}
    {phase === 'playing' && <p>Video playing. You can pause and resume.</p>}
    {phase === 'paused' && <p>Video paused. Press play to continue.</p>}
    {phase === 'error' && <div role="alert"><p>The introduction could not be played. {policy.required ? 'Please try again or contact staff. The video is required before signing.' : 'You can try again or continue to your documents.'}</p><button type="button" onClick={() => setAttempt((value) => value + 1)}>Retry video</button></div>}
    {phase !== 'error' && <div className="contract-intro-progress"><progress aria-label="Video progress" max="100" value={complete ? 100 : percent} /><span>{complete ? 'Video complete' : `${percent}% viewed`}</span></div>}
    <button type="button" className="contract-primary" disabled={policy.required && !complete} onClick={() => onContinue(complete ? { videoId: policy.videoId, completed: true } : null)}>{complete ? 'Continue to documents' : policy.required ? 'Watch video to continue' : 'Skip introduction'}</button>
  </section>;
}
