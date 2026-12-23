// Standard thumbnail shape and export size per work type.
export const RATIOS = Object.freeze({
  website: { width: 1600, height: 1000 },
  app_tool: { width: 1600, height: 1000 },
  ui_component: { width: 1200, height: 900 },
  graphic_case: { width: 1200, height: 1500 },
  edited_video: { width: 1280, height: 720 },
});
export const ratioFor = (type) => RATIOS[type] || RATIOS.website;

const shape = (label, width, height) => Object.freeze({ label, width, height });
// Types whose cover may take more than one shape. `original` keeps the whole image.
export const CROP_CHOICES = Object.freeze({
  graphic_case: [
    Object.freeze({ label: 'Original (no cropping)', original: true }),
    shape('4:5 portrait', 1200, 1500), shape('1:1 square', 1500, 1500), shape('3:4 portrait', 1125, 1500),
    shape('2:3 poster', 1000, 1500), shape('9:16 story', 1080, 1920), shape('4:3 landscape', 1600, 1200),
    shape('3:2 landscape', 1500, 1000), shape('16:9 wide', 1920, 1080),
  ],
  edited_video: [shape('16:9 horizontal', 1280, 720), shape('9:16 vertical', 720, 1280)],
});

/** Export size for the "original" choice: same shape, longest side at most 1920px. */
export function originalSize(width, height) {
  const scale = Math.min(1, 1920 / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
