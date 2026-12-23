// Standard thumbnail shape and export size per work type.
export const RATIOS = Object.freeze({
  website: { width: 1600, height: 1000 },
  app_tool: { width: 1600, height: 1000 },
  ui_component: { width: 1200, height: 900 },
  graphic_case: { width: 1200, height: 1500 },
  edited_video: { width: 1280, height: 720 },
});
export const ratioFor = (type) => RATIOS[type] || RATIOS.website;
