// Shared cover media renderer for project cards (admin + public site).
// Supports static images, animated GIFs, and lazy-loaded looping MP4/WebM videos
// with poster image, hover/focus playback for dense grids, concurrency-capped
// IntersectionObserver playback, and reduced-motion fallback.

const MAX_ACTIVE_VIDEOS = 3;
const MAX_CACHED_HOVER_VIDEOS = 3;
const HOVER_INTENT_MS = 120;

const reducedMotion = () =>
  typeof window !== 'undefined'
  && window.matchMedia
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function isVideoUrl(url) {
  return /\.(?:mp4|webm)(?:$|[?#])/i.test(url || '');
}

const intersectingVideos = new Set();
const activeVideos = new Set();
const hoverVideoCache = []; // LRU list of hover videos that currently have a `src` attached

function touchHoverCache(video) {
  const idx = hoverVideoCache.indexOf(video);
  if (idx !== -1) hoverVideoCache.splice(idx, 1);
  hoverVideoCache.push(video);
  while (hoverVideoCache.length > MAX_CACHED_HOVER_VIDEOS) {
    const oldest = hoverVideoCache[0];
    if (oldest.classList.contains('is-playing')) break;
    hoverVideoCache.shift();
    if (oldest.getAttribute('src')) {
      oldest.pause();
      oldest.removeAttribute('src');
      oldest.load();
    }
  }
}

function playVideo(video) {
  const src = video.dataset.src;
  if (src && !video.getAttribute('src')) {
    video.src = src;
  }
  activeVideos.add(video);
  video.classList.add('is-playing');
  video.play().catch(() => {
    activeVideos.delete(video);
    video.classList.remove('is-playing');
  });
}

function pauseVideo(video) {
  activeVideos.delete(video);
  video.classList.remove('is-playing');
  if (!video.paused) video.pause();
}

function syncViewportVideos() {
  if (reducedMotion()) return;
  for (const video of [...activeVideos]) {
    if (!video.isConnected || !intersectingVideos.has(video)) {
      pauseVideo(video);
    }
  }
  for (const video of intersectingVideos) {
    if (activeVideos.size >= MAX_ACTIVE_VIDEOS) break;
    if (!activeVideos.has(video)) {
      playVideo(video);
    }
  }
}

const activeObserver = typeof IntersectionObserver !== 'undefined'
  ? new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const video = entry.target;
      if (entry.isIntersecting) intersectingVideos.add(video);
      else intersectingVideos.delete(video);
    }
    syncViewportVideos();
  }, { rootMargin: '50px 0px' })
  : null;

function playIcon(playing) {
  return playing ? '❚❚' : '▶';
}

/**
 * Builds a cover media element.
 * - `playMode: 'hover'` (recommended for dense grids like /ui-components): renders
 *   the lightweight poster immediately and only loads/plays the video while hovered
 *   or focused (or toggled via play button on reduced-motion / touch devices).
 * - `playMode: 'viewport'` (default): auto-plays on screen, capped to MAX_ACTIVE_VIDEOS
 *   simultaneously so decoding never spikes on long pages.
 */
export function createCoverMedia({
  imageUrl = null,
  videoUrl = null,
  alt = '',
  className = '',
  lazy = true,
  playMode = 'viewport',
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

  const isHoverMode = playMode === 'hover';
  const wrap = document.createElement('span');
  wrap.className = `cover-media-wrap${isHoverMode ? ' is-hover-play' : ''}${className ? ` ${className}` : ''}`;

  const video = document.createElement('video');
  video.className = 'cover-media-video';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('loop', '');
  video.setAttribute('playsinline', '');
  if (!isHoverMode && !reducedMotion()) {
    video.autoplay = true;
    video.setAttribute('autoplay', '');
  }
  video.preload = 'none';
  if (imageUrl) video.poster = imageUrl;
  video.dataset.src = videoUrl;
  if (alt) video.setAttribute('aria-label', alt);
  else video.setAttribute('aria-hidden', 'true');
  if (onError) video.addEventListener('error', onError);

  if (isHoverMode && imageUrl) {
    // Paint the static poster immediately so the card stays crisp with zero video decode cost.
    const posterImg = document.createElement('img');
    posterImg.className = 'cover-media-poster';
    posterImg.src = imageUrl;
    posterImg.alt = alt;
    if (lazy) posterImg.loading = 'lazy';
    posterImg.decoding = 'async';
    if (onError) posterImg.addEventListener('error', onError);
    wrap.appendChild(posterImg);
  }

  wrap.appendChild(video);

  const attachToggleButton = () => {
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
        video.classList.add('is-playing');
        video.play().then(() => {
          toggle.textContent = playIcon(true);
          toggle.setAttribute('aria-pressed', 'true');
          toggle.setAttribute('aria-label', alt ? `Pause video: ${alt}` : 'Pause cover video');
        }).catch(() => {
          video.classList.remove('is-playing');
        });
      } else {
        pauseVideo(video);
        toggle.textContent = playIcon(false);
        toggle.setAttribute('aria-pressed', 'false');
        toggle.setAttribute('aria-label', alt ? `Play video: ${alt}` : 'Play cover video');
      }
    });
    wrap.appendChild(toggle);
  };

  if (isHoverMode) {
    const badge = document.createElement('span');
    badge.className = 'cover-media-badge';
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = '▶';
    wrap.appendChild(badge);

    let hoverTimer = null;
    const startNow = () => {
      if (!video.getAttribute('src')) video.src = videoUrl;
      touchHoverCache(video);
      wrap.classList.add('is-hovered');
      video.play().then(() => {
        video.classList.add('is-playing');
      }).catch(() => {});
    };
    const start = () => {
      if (hoverTimer) return;
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        startNow();
      }, HOVER_INTENT_MS);
    };
    const stop = () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = null;
      }
      wrap.classList.remove('is-hovered');
      pauseVideo(video);
    };
    wrap.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') start();
    });
    wrap.addEventListener('pointerleave', stop);
    // Also react when hovering or focusing the parent card/button.
    queueMicrotask(() => {
      const host = wrap.closest('.work-card, .project-item');
      if (!host || host === wrap) return;
      host.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' || e.pointerType === 'pen') start();
      });
      host.addEventListener('pointerleave', stop);
      host.addEventListener('focusin', start);
      host.addEventListener('focusout', (e) => {
        if (!host.contains(e.relatedTarget)) stop();
      });
    });
  } else if (reducedMotion()) {
    attachToggleButton();
  } else if (activeObserver) {
    activeObserver.observe(video);
  } else {
    playVideo(video);
  }

  return wrap;
}
