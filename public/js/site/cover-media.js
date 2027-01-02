// Shared cover media renderer for project cards (admin + public site).
// Supports static images, animated GIFs, and lazy-loaded looping MP4/WebM videos
// with poster image, IntersectionObserver viewport playback, and reduced-motion
// fallback (poster + manual Play/Pause button).

const reducedMotion = () =>
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function isVideoUrl(url) {
  return /\.(?:mp4|webm)(?:$|[?#])/i.test(url || '');
}

const activeObserver = typeof IntersectionObserver !== 'undefined'
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const video = entry.target;
      const src = video.dataset.src;
      if (entry.isIntersecting) {
        if (src && !video.getAttribute('src')) {
          video.src = src;
        }
        if (!reducedMotion()) {
          video.play().catch(() => {});
        }
      } else if (!video.paused) {
        video.pause();
      }
    }
  }, { rootMargin: '150px 0px' })
  : null;

function playIcon(playing) {
  return playing ? '❚❚' : '▶';
}

/**
 * Builds a cover media element.
 * When `videoUrl` is provided, renders a `<video autoplay muted loop playsinline>`
 * (loaded & played only while on screen via IntersectionObserver; under
 * `prefers-reduced-motion: reduce`, shows the poster with a manual Play toggle).
 */
export function createCoverMedia({
  imageUrl = null,
  videoUrl = null,
  alt = '',
  className = '',
  lazy = true,
  onError = null,
} = {}) {
  if (!videoUrl) {
    const img = document.createElement('img');
    if (className) img.className = className;
    img.src = imageUrl || '';
    img.alt = alt;
    if (lazy) img.loading = 'lazy';
    img.decoding = 'async';
    if (onError) img.addEventListener('error', onError);
    return img;
  }

  const wrap = document.createElement('span');
  wrap.className = `cover-media-wrap${className ? ` ${className}` : ''}`;

  const video = document.createElement('video');
  video.className = 'cover-media-video';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('loop', '');
  video.setAttribute('playsinline', '');
  if (!reducedMotion()) {
    video.autoplay = true;
    video.setAttribute('autoplay', '');
  }
  video.preload = 'none';
  if (imageUrl) video.poster = imageUrl;
  video.dataset.src = videoUrl;
  if (alt) video.setAttribute('aria-label', alt);
  else video.setAttribute('aria-hidden', 'true');
  if (onError) video.addEventListener('error', onError);

  wrap.appendChild(video);

  if (reducedMotion()) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'cover-media-play';
    toggle.setAttribute('aria-label', alt ? `Play video: ${alt}` : 'Play cover video');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.textContent = playIcon(false);
    toggle.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!video.getAttribute('src')) video.src = videoUrl;
      if (video.paused) {
        video.play().then(() => {
          toggle.textContent = playIcon(true);
          toggle.setAttribute('aria-pressed', 'true');
          toggle.setAttribute('aria-label', alt ? `Pause video: ${alt}` : 'Pause cover video');
        }).catch(() => {});
      } else {
        video.pause();
        toggle.textContent = playIcon(false);
        toggle.setAttribute('aria-pressed', 'false');
        toggle.setAttribute('aria-label', alt ? `Play video: ${alt}` : 'Play cover video');
      }
    });
    wrap.appendChild(toggle);
  } else if (activeObserver) {
    activeObserver.observe(video);
  } else {
    video.src = videoUrl;
    video.play().catch(() => {});
  }

  return wrap;
}
