// Extracts a PNG poster frame from a local video File/Blob in the browser.
// Used automatically when a user uploads a video cover without a separate poster image.

export function extractVideoPoster(videoFile, { seekSeconds = 0.25, timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(videoFile);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    };
    const fail = (message) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };
    const capture = () => {
      if (settled) return;
      if (!video.videoWidth || !video.videoHeight) {
        fail('Could not read video dimensions to generate a poster frame.');
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (settled) return;
        if (!blob) {
          fail('Could not encode a PNG poster frame from this video.');
          return;
        }
        settled = true;
        cleanup();
        resolve(new File([blob], 'cover.png', { type: 'image/png' }));
      }, 'image/png');
    };

    const timer = setTimeout(() => fail('Timed out while generating a poster frame from the video.'), timeoutMs);
    video.addEventListener('error', () => fail('This browser could not decode the video to generate a poster frame.'), { once: true });
    video.addEventListener('loadedmetadata', () => {
      const target = Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(seekSeconds, video.duration / 2)
        : 0;
      if (target > 0) {
        video.addEventListener('seeked', capture, { once: true });
        try {
          video.currentTime = target;
        } catch {
          video.addEventListener('loadeddata', capture, { once: true });
        }
      } else {
        video.addEventListener('loadeddata', capture, { once: true });
      }
    }, { once: true });

    video.src = url;
  });
}

/**
 * Captures the current displayed frame from a `<video>` element as an image File
 * (WebP by default, falling back to PNG if unsupported).
 */
export function captureVideoFrame(videoEl, { filename = 'cover.webp', mimeType = 'image/webp', quality = 0.9 } = {}) {
  return new Promise((resolve, reject) => {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
      reject(new Error('Wait for the video frame to load before capturing an image.'));
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth;
    canvas.height = videoEl.videoHeight;
    try {
      const ctx = canvas.getContext('2d');
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob) {
          const outName = blob.type === 'image/png' ? filename.replace(/\.webp$/i, '.png') : filename;
          resolve(new File([blob], outName, { type: blob.type || mimeType }));
          return;
        }
        // Fallback to PNG if WebP encoding returned null.
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) {
            reject(new Error('Could not encode an image from this video frame.'));
            return;
          }
          resolve(new File([pngBlob], filename.replace(/\.webp$/i, '.png'), { type: 'image/png' }));
        }, 'image/png');
      }, mimeType, quality);
    } catch (error) {
      reject(error);
    }
  });
}
