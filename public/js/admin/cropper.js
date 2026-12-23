// Cover crop step: drag to position, slider/wheel to zoom, locked to the type's ratio.
// Exports WebP at the standard size (JPEG where the browser cannot write WebP).
import { h } from './dom.js';
import { IMAGE_MAX_BYTES } from './validators.js';
import { originalSize } from '../site/ratios.js';

const encode = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

async function exportCrop(img, rect, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  let type = 'image/webp';
  for (const quality of [0.92, 0.82, 0.7, 0.55]) {
    ctx.clearRect(0, 0, size.width, size.height);
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
    let blob = await encode(canvas, type, quality);
    if (!blob || blob.type !== type) {
      // Safari: no WebP encoder. JPEG has no transparency, so paint a background behind the image.
      type = 'image/jpeg';
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#111216';
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.globalCompositeOperation = 'source-over';
      blob = await encode(canvas, type, quality);
    }
    if (blob && blob.size <= IMAGE_MAX_BYTES) {
      return new File([blob], `cover.${type === 'image/webp' ? 'webp' : 'jpg'}`, { type });
    }
  }
  throw new Error('The cropped image is still over 5 MB.');
}

/**
 * Resolves with the cropped File, or null when cancelled.
 * `choices` (optional) lets the user pick the shape; otherwise the crop is locked to `fixed`.
 */
export function cropImage(source, fixed, choices = null) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(source);
    const img = h('img', { alt: '', draggable: 'false' });
    const view = h('div', { class: 'crop-view', tabindex: '0', 'aria-label': 'Crop area. Drag or use arrow keys to move.' }, img);
    let size = fixed;
    const shapeView = () => {
      view.style.aspectRatio = `${size.width} / ${size.height}`;
      view.style.width = `min(100%, ${(55 * size.width) / size.height}vh)`;
    };
    shapeView();
    const picker = choices ? h('select', { class: 'input', 'aria-label': 'Cover shape' },
      choices.map((c, i) => h('option', { value: String(i) }, c.label))) : null;
    const zoom = h('input', { type: 'range', min: '1', max: '4', step: '0.01', value: '1', 'aria-label': 'Zoom' });
    const cancel = h('button', { class: 'btn btn-outline', type: 'button' }, 'Cancel');
    const apply = h('button', { class: 'btn btn-default', type: 'button', disabled: true }, 'Use this crop');
    const dialog = h('dialog', { class: 'modal crop-modal', 'aria-label': 'Crop cover' },
      h('div', { class: 'modal-body' }, h('h2', {}, 'Crop cover'), picker, view, zoom),
      h('div', { class: 'modal-actions' }, cancel, apply));
    let cx = 0;
    let cy = 0;
    let result = null;
    let last = null;

    const scale = () => Math.max(view.clientWidth / img.naturalWidth, view.clientHeight / img.naturalHeight) * Number(zoom.value);
    const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
    function rect() {
      const s = scale();
      const width = view.clientWidth / s;
      const height = view.clientHeight / s;
      cx = clamp(cx, width / 2, img.naturalWidth - width / 2);
      cy = clamp(cy, height / 2, img.naturalHeight - height / 2);
      return { x: cx - width / 2, y: cy - height / 2, width, height, s };
    }
    function paint() {
      if (!img.naturalWidth) return;
      const r = rect();
      Object.assign(img.style, { width: `${img.naturalWidth * r.s}px`, left: `${-r.x * r.s}px`, top: `${-r.y * r.s}px` });
    }
    const move = (dx, dy) => { const s = scale(); cx -= dx / s; cy -= dy / s; paint(); };

    view.addEventListener('pointerdown', (e) => { last = e; view.setPointerCapture(e.pointerId); });
    view.addEventListener('pointermove', (e) => {
      if (!last) return;
      move(e.clientX - last.clientX, e.clientY - last.clientY);
      last = e;
    });
    for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, () => { last = null; });
    view.addEventListener('wheel', (e) => { e.preventDefault(); zoom.value = String(Number(zoom.value) - e.deltaY * 0.002); paint(); }, { passive: false });
    view.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [20, 0], ArrowRight: [-20, 0], ArrowUp: [0, 20], ArrowDown: [0, -20] }[e.key];
      if (step) { e.preventDefault(); move(...step); }
    });
    zoom.addEventListener('input', paint);
    const choose = () => {
      const choice = choices[Number(picker.value)];
      size = choice.original ? originalSize(img.naturalWidth, img.naturalHeight) : choice;
      shapeView();
      zoom.value = '1';
      cx = img.naturalWidth / 2;
      cy = img.naturalHeight / 2;
      paint();
    };
    picker?.addEventListener('change', choose);
    const onResize = () => paint();
    window.addEventListener('resize', onResize);

    cancel.addEventListener('click', () => dialog.close());
    apply.addEventListener('click', async () => {
      apply.disabled = true;
      try {
        result = await exportCrop(img, rect(), size);
        dialog.close();
      } catch (error) {
        reject(error);
        dialog.close();
      }
    });
    dialog.addEventListener('close', () => {
      window.removeEventListener('resize', onResize);
      URL.revokeObjectURL(url);
      dialog.remove();
      resolve(result);
    });
    img.addEventListener('load', () => {
      cx = img.naturalWidth / 2;
      cy = img.naturalHeight / 2;
      if (picker) {
        // Videos start on the orientation of the chosen image; graphics start on "original".
        const tall = img.naturalHeight > img.naturalWidth;
        const match = choices.findIndex((c) => c.original || (c.height > c.width) === tall);
        picker.value = String(Math.max(match, 0));
        choose();
      } else paint();
      apply.disabled = false;
    });
    img.addEventListener('error', () => { reject(new Error('This image could not be read.')); dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
    img.src = url;
  });
}
