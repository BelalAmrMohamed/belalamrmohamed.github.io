// Project editor: form, inline validation, character counters, image upload,
// live preview, unsaved-changes tracking and saving.

import { $, $$, h, debounce, safeStorage, announce } from './dom.js';
import { client, run } from './api.js';
import { toast, registerDirty, confirmDiscard, setBusy } from './ui.js';
import { topSortOrder } from './model.js';
import {
  validateProject, validateImageFile, WORK_TYPES, isUrlOrSitePath, IMAGE_MAX_BYTES, LIMITS,
} from './validators.js';
import { uploadProjectImage, uploadCoverVideo, removeObjects, removeUnreferencedImages, removeAssetObjects } from './images.js';
import { extractVideoPoster, captureVideoFrame } from './video-poster.js';
import { initAssetsPanel } from './assets-panel.js';
import { initVideoPanel } from './video-panel.js';
import { initComponentPanel } from './component-panel.js';
import { cropImage } from './cropper.js';
import { ratioFor, CROP_CHOICES } from '../site/ratios.js';
import { VIDEO_BUCKET, COVER_VIDEO_TYPES, validateCoverVideoFile } from '../site/asset-model.js';
import { createCoverMedia } from '../site/cover-media.js';

const TABLE = 'portfolio_projects';
const DRAFT_KEY = 'portfolio_admin_project_draft';

const FIELDS = {
  title: 'projectTitle',
  category: 'projectCategory',
  summary: 'projectSummary',
  image_url: 'projectImage',
  project_url: 'projectUrl',
  github_url: 'projectGithub',
  android_url: 'projectAndroidUrl',
  android_lite_url: 'projectAndroidLiteUrl',
  status: 'projectStatus',
  work_type: 'projectWorkType',
  slug: 'projectSlug',
};
const ERROR_IDS = {
  title: 'projectTitleError',
  category: 'projectCategoryError',
  summary: 'projectSummaryError',
  image_url: 'projectImageError',
  project_url: 'projectUrlError',
  github_url: 'projectGithubError',
  android_url: 'projectAndroidUrlError',
  android_lite_url: 'projectAndroidLiteUrlError',
  work_type: 'projectWorkTypeError',
  slug: 'projectSlugError',
};

export function initEditor({ getProjects, onSaved, showList, showEditor }) {
  const form = $('#projectForm');
  const el = (id) => document.getElementById(id);
  const imageFile = $('#imageFile');

  let editing = null; // the stored project being edited, or null for a new one
  let baseline = '';
  let pendingFile = null; // File chosen but not yet uploaded
  let pendingPreviewUrl = null;
  let pendingVideoFile = null; // MP4/WebM cover video chosen but not yet uploaded
  let pendingVideoPreviewUrl = null;
  let removeRequested = false;
  let removeVideoRequested = false;
  let cropSource = null; // original of the chosen cover, so a type change can re-crop it
  let croppedFor = '';
  let needsReload = false; // a row was written but the editor stayed open (upload failed)
  let lastDefaultCategory = '';
  let saving = false;
  let open = false;

  // Case images (graphic designs). Cover sync keeps the legacy image_url in step.
  const assets = initAssetsPanel({
    getProject: () => editing,
    syncCover: (url) => syncCoverShared(url),
  });
  const videoPanel = initVideoPanel({ getProject: () => editing, syncCover: (url) => syncCoverShared(url) });
  const componentPanel = initComponentPanel({ getProject: () => editing });
  registerDirty('video-upload', () => open && videoPanel.isUploading());
  const panels = [assets, videoPanel, componentPanel];
  const mediaPending = () => panels.some((p) => p.pending());
  registerDirty('media', () => open && !saving && mediaPending());
  // Keeps the legacy image_url field/baseline in step after the server-side cover changed.
  function syncCoverShared(url) {
    if (!editing) return;
    const untouched = !pendingFile && !removeRequested
      && el('projectImage').value.trim() === (editing.image_url || '');
    editing.image_url = url;
    if (!untouched) return;
    const base = JSON.parse(baseline);
    base.image_url = url || '';
    baseline = JSON.stringify(base);
    el('projectImage').value = url || '';
    renderImage();
    renderPreview();
    syncDirtyBadge();
  }
  // Each type only shows the link fields that make sense for it (values in hidden fields are kept).
  const TYPE_FIELDS = {
    website: { url: 'Main link (website URL)', github: 'Source code (optional)' },
    app_tool: { url: 'Main link (app URL)', github: 'GitHub URL' },
    graphic_case: { url: 'Case link, e.g. Behance (optional)', github: null },
    ui_component: { url: null, github: 'Source repository (optional)' },
    edited_video: { url: 'Video link (optional)', github: null },
  };
  function applyTypeLayout(workType) {
    const cfg = TYPE_FIELDS[workType] || { url: 'Project URL', github: 'GitHub URL' };
    for (const [key, id, labelFor] of [['url', 'projectUrl', 'projectUrl'], ['github', 'projectGithub', 'projectGithub']]) {
      const field = el(id).closest('.field');
      if (!field) continue;
      field.hidden = cfg[key] === null;
      const label = field.querySelector(`label[for="${labelFor}"]`);
      if (label && cfg[key]) label.textContent = cfg[key];
    }
    const androidRow = el('androidLinksRow');
    if (androidRow) androidRow.hidden = !(workType === 'website' || workType === 'app_tool' || !workType);
  }
  let assetsKey = '';
  function refreshAssets(force = false) {
    const workType = el('projectWorkType').value;
    applyTypeLayout(typeFieldsReady() ? workType : '');
    const key = `${editing?.id || 'new'}|${typeFieldsReady() ? workType : ''}`;
    if (!force && key === assetsKey) return;
    assetsKey = key;
    assets.show({ project: editing, workType, ready: typeFieldsReady() });
    videoPanel.show({ project: editing, workType, ready: typeFieldsReady() });
    componentPanel.show({ project: editing, workType, ready: typeFieldsReady() });
  }

  // ---- form <-> values --------------------------------------------------------------------------
  // The type/slug fields exist only after the 20261119000100 migration is applied.
  const typeFieldsReady = () => !getProjects().length || getProjects().some((p) => 'work_type' in p);

  function readValues() {
    const typed = typeFieldsReady()
      ? { work_type: el('projectWorkType').value, slug: el('projectSlug').value }
      : {};
    return {
      ...typed,
      title: el('projectTitle').value,
      category: el('projectCategory').value,
      summary: el('projectSummary').value,
      image_url: el('projectImage').value,
      project_url: el('projectUrl').value,
      github_url: el('projectGithub').value,
      android_url: el('projectAndroidUrl').value,
      android_lite_url: el('projectAndroidLiteUrl').value,
      status: el('projectStatus').value,
      is_published: el('projectPublished').checked,
    };
  }

  function writeValues(project) {
    el('workTypeRow').hidden = !typeFieldsReady();
    el('projectWorkType').value = project?.work_type || '';
    el('projectSlug').value = project?.slug || '';
    el('projectTitle').value = project?.title || '';
    el('projectCategory').value = project?.category || '';
    el('projectSummary').value = project?.summary || '';
    el('projectImage').value = project?.image_url || '';
    el('projectUrl').value = project?.project_url || '';
    el('projectGithub').value = project?.github_url || '';
    el('projectAndroidUrl').value = project?.android_url || '';
    el('projectAndroidLiteUrl').value = project?.android_lite_url || '';
    el('projectStatus').value = project?.status || 'active';
    el('projectPublished').checked = project ? Boolean(project.is_published) : true;
  }

  const snapshot = () => JSON.stringify({
    ...readValues(),
    file: pendingFile ? pendingFile.name + pendingFile.size : '',
    videoFile: pendingVideoFile ? pendingVideoFile.name + pendingVideoFile.size : '',
    removeRequested,
    removeVideoRequested,
  });
  const isDirty = () => open && !saving && snapshot() !== baseline;

  registerDirty('project-form', isDirty);

  // ---- errors ---------------------------------------------------------------------------------------
  function setError(field, message) {
    const input = el(FIELDS[field]);
    const box = el(ERROR_IDS[field]);
    if (!input || !box) return;
    box.textContent = message || '';
    box.hidden = !message;
    if (message) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }

  function clearErrors() {
    Object.keys(ERROR_IDS).forEach((field) => setError(field, ''));
    const summary = el('formErrorSummary');
    summary.hidden = true;
    summary.textContent = '';
  }

  function currentForValidation() {
    const values = readValues();
    // While a file is waiting to upload the URL box is ignored.
    if (pendingFile) values.image_url = '';
    return values;
  }

  function validateField(field) {
    const { errors } = validateProject(currentForValidation());
    setError(field, errors[field] || '');
  }

  // ---- counters ----------------------------------------------------------------------------------------
  function updateCounters() {
    $$('.counter').forEach((counter) => {
      const input = el(counter.dataset.countFor);
      const max = Number(counter.dataset.max);
      const length = input.value.trim().length;
      counter.textContent = `${length}/${max}`;
      counter.dataset.state = length > max ? 'over' : length >= max * 0.9 ? 'near' : 'ok';
    });
  }

  // ---- image ---------------------------------------------------------------------------------------------
  function effectiveImageSrc() {
    if (pendingPreviewUrl) return pendingPreviewUrl;
    if (removeRequested) return '';
    const value = el('projectImage').value.trim();
    return value && isUrlOrSitePath(value) ? value : '';
  }

  const isGifUrl = (src) => /\.gif(?:$|[?#])/i.test(src || '');

  function effectiveVideoSrc() {
    if (pendingVideoPreviewUrl) return pendingVideoPreviewUrl;
    if (removeVideoRequested) return '';
    return editing?.cover_video_url || '';
  }

  function renderImage() {
    const src = effectiveImageSrc();
    const videoSrc = effectiveVideoSrc();
    const preview = el('imagePreview');
    const videoPreview = el('videoPreview');
    const placeholder = el('imagePlaceholder');
    const videoPlaceholder = el('videoPlaceholder');

    // Image / poster preview (always independent of video)
    if (src) {
      preview.hidden = false;
      preview.src = src;
      placeholder.hidden = true;
    } else {
      preview.hidden = true;
      preview.removeAttribute('src');
      placeholder.hidden = false;
    }

    // Cover video preview (always independent of image)
    if (videoPreview) {
      if (videoSrc) {
        videoPreview.hidden = false;
        if (src) videoPreview.poster = src; else videoPreview.removeAttribute('poster');
        if (videoPreview.getAttribute('src') !== videoSrc) videoPreview.src = videoSrc;
        if (videoPlaceholder) videoPlaceholder.hidden = true;
      } else {
        videoPreview.pause();
        videoPreview.hidden = true;
        videoPreview.removeAttribute('src');
        videoPreview.removeAttribute('poster');
        if (videoPlaceholder) videoPlaceholder.hidden = false;
      }
    }

    const hasImage = Boolean(src) || (editing?.image_url && !removeRequested);
    const hasVideo = Boolean(videoSrc) || (editing?.cover_video_url && !removeVideoRequested);
    const isGif = pendingFile ? pendingFile.type === 'image/gif' : isGifUrl(src);
    el('removeImageBtn').hidden = !hasImage && !pendingFile;
    if (el('removeCoverVideoBtn')) el('removeCoverVideoBtn').hidden = !hasVideo && !pendingVideoFile;
    const captureBtn = el('capturePosterBtn');
    if (captureBtn) {
      captureBtn.hidden = !videoSrc;
      captureBtn.textContent = hasImage ? 'Update image' : 'Set image';
      captureBtn.title = hasImage
        ? 'Replace the cover image with the current video frame'
        : 'Capture the current video frame as the cover image';
    }
    el('recropBtn').hidden = isGif || !(pendingFile ? cropSource : src);
    el('uploadBtn').textContent = hasImage || pendingFile ? 'Replace image' : 'Upload image';
    if (el('uploadCoverVideoBtn')) {
      el('uploadCoverVideoBtn').textContent = hasVideo || pendingVideoFile ? 'Replace video' : 'Upload video';
    }
    el('projectImage').disabled = Boolean(pendingFile);
    const notes = [];
    if (pendingVideoFile) notes.push(`Video: ${pendingVideoFile.name} (${(pendingVideoFile.size / 1048576).toFixed(2)} MB) will be uploaded when you save.`);
    if (pendingFile) notes.push(`Image: ${pendingFile.name} (${(pendingFile.size / 1048576).toFixed(2)} MB) will be uploaded when you save.`);
    el('imageFileNote').textContent = notes.join(' ');
  }

  function dropPending() {
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    pendingPreviewUrl = null;
    pendingFile = null;
    cropSource = null;
    imageFile.value = '';
  }

  function dropPendingVideo() {
    if (pendingVideoPreviewUrl) URL.revokeObjectURL(pendingVideoPreviewUrl);
    pendingVideoPreviewUrl = null;
    pendingVideoFile = null;
    imageFile.value = '';
    if (el('coverVideoFile')) el('coverVideoFile').value = '';
  }

  const currentRatio = () => ratioFor(el('projectWorkType').value);
  function applyRatio() {
    const { width, height } = currentRatio();
    el('projectEditorView').style.setProperty('--cover-ratio', `${width} / ${height}`);
  }

  async function crop(source) {
    try {
      const file = await cropImage(source, currentRatio(), CROP_CHOICES[el('projectWorkType').value] || null);
      imageFile.value = '';
      if (!file) return;
      dropPending();
      cropSource = source;
      croppedFor = el('projectWorkType').value;
      pendingFile = file;
      pendingPreviewUrl = URL.createObjectURL(file);
      removeRequested = false;
      setError('image_url', '');
      renderImage();
      renderPreview();
      syncDirtyBadge();
      announce('Cover ready. It uploads when you save.');
    } catch (error) {
      toast(error.message, { kind: 'error' });
    }
  }

  // The source may be large: only the cropped export has to fit the upload limit.
  // Animated GIFs and MP4/WebM cover videos skip the canvas cropper.
  function chooseFile(file) {
    if (Object.hasOwn(COVER_VIDEO_TYPES, file.type)) {
      const problem = validateCoverVideoFile(file);
      if (problem) {
        setError('image_url', problem);
        toast(problem, { kind: 'error' });
        imageFile.value = '';
        return;
      }
      dropPendingVideo();
      pendingVideoFile = file;
      pendingVideoPreviewUrl = URL.createObjectURL(file);
      removeVideoRequested = false;
      setError('image_url', '');
      renderImage();
      renderPreview();
      syncDirtyBadge();
      if (!effectiveImageSrc()) {
        extractVideoPoster(file).then((poster) => {
          if (pendingVideoFile !== file || effectiveImageSrc()) return;
          pendingFile = poster;
          pendingPreviewUrl = URL.createObjectURL(poster);
          removeRequested = false;
          renderImage();
          renderPreview();
          syncDirtyBadge();
          announce('Cover video and auto-generated poster ready. They upload when you save.');
        }).catch(() => {});
      }
      announce('Cover video ready. It uploads when you save.');
      return;
    }
    const isGif = file.type === 'image/gif';
    const problem = validateImageFile({ type: file.type, size: isGif ? file.size : Math.min(file.size, IMAGE_MAX_BYTES) });
    if (problem) {
      setError('image_url', problem);
      toast(problem, { kind: 'error' });
      imageFile.value = '';
      return;
    }
    if (isGif) {
      dropPending();
      pendingFile = file;
      pendingPreviewUrl = URL.createObjectURL(file);
      removeRequested = false;
      setError('image_url', '');
      renderImage();
      renderPreview();
      syncDirtyBadge();
      announce('GIF cover ready. It uploads when you save.');
      return;
    }
    crop(file);
  }

  async function recrop() {
    if (cropSource) return crop(cropSource);
    try {
      const response = await fetch(effectiveImageSrc(), { cache: 'reload' });
      if (!response.ok) throw new Error();
      await crop(await response.blob());
    } catch {
      toast('This cover cannot be downloaded for cropping. Upload the original file instead.', { kind: 'error' });
    }
  }

  function removeImage() {
    dropPending();
    el('projectImage').value = '';
    removeRequested = Boolean(editing?.image_url);
    setError('image_url', '');
    renderImage();
    renderPreview();
    syncDirtyBadge();
    announce('Image removed.');
  }

  async function setPosterFromVideo() {
    const videoEl = el('videoPreview');
    const videoSrc = effectiveVideoSrc();
    if (!videoEl || !videoSrc) return;
    const btn = el('capturePosterBtn');
    const hadImage = Boolean(effectiveImageSrc()) || (Boolean(editing?.image_url) && !removeRequested);
    setBusy(btn, true, 'Capturing…');
    try {
      let frame;
      try {
        frame = await captureVideoFrame(videoEl);
      } catch (err) {
        // Fallback if the video element had CORS tainting or hadn't loaded a frame yet.
        const seekSeconds = Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0.25;
        if (pendingVideoFile) {
          frame = await extractVideoPoster(pendingVideoFile, { seekSeconds });
        } else {
          const res = await fetch(videoSrc);
          if (!res.ok) throw err;
          frame = await extractVideoPoster(await res.blob(), { seekSeconds });
        }
      }
      dropPending();
      pendingFile = frame;
      pendingPreviewUrl = URL.createObjectURL(frame);
      removeRequested = false;
      setError('image_url', '');
      renderImage();
      renderPreview();
      syncDirtyBadge();
      const msg = hadImage
        ? 'Cover image updated from video frame. Save to apply.'
        : 'Cover image set from video frame. Save to apply.';
      toast(msg, { kind: 'success' });
      announce(msg);
    } catch (error) {
      toast(`Could not capture frame from video. ${error.message}`, { kind: 'error' });
    } finally {
      setBusy(btn, false);
      renderImage();
    }
  }

  function removeCoverVideo() {
    dropPendingVideo();
    removeVideoRequested = Boolean(editing?.cover_video_url);
    setError('image_url', '');
    renderImage();
    renderPreview();
    syncDirtyBadge();
    announce('Cover video removed.');
  }

  // ---- live preview ------------------------------------------------------------------------------------------
  function renderPreview() {
    const values = readValues();
    const title = values.title.trim() || 'Untitled project';
    const category = values.category.trim() || 'Category';
    const src = effectiveImageSrc();
    const videoSrc = effectiveVideoSrc();

    const picture = () => ((src || videoSrc)
      ? createCoverMedia({ imageUrl: src || null, videoUrl: videoSrc || null, className: 'pv-img', lazy: false })
      : h('div', { class: 'pv-img pv-img-empty' }, 'No image'));

    $('#previewCard').replaceChildren(
      picture(),
      h('div', { class: 'pv-text' },
        h('div', { class: 'pv-cat' }, category),
        h('div', { class: 'pv-title' }, title)));

    const badge = $('#previewVisibility');
    const hidden = values.status === 'archived' ? 'Hidden: archived' : !values.is_published ? 'Hidden: saved as a draft' : null;
    badge.textContent = hidden || (values.status === 'featured' ? 'Visible on the site · featured' : 'Visible on the site');
    badge.dataset.state = hidden ? 'hidden' : 'visible';
  }

  const refresh = debounce(() => {
    updateCounters();
    renderPreview();
    syncDirtyBadge();
  }, 60);

  function syncDirtyBadge() {
    const dirty = isDirty();
    $('#dirtyBadge').hidden = !dirty;
    const saveBar = el('projectEditorView')?.querySelector('.editor-save-bar');
    if (saveBar) saveBar.hidden = !dirty;
    const barState = el('editorSaveState');
    if (barState) {
      barState.textContent = dirty
        ? 'You have unsaved changes'
        : editing ? 'All changes saved' : 'Ready to create';
      barState.dataset.state = dirty ? 'dirty' : 'clean';
    }
  }

  // ---- open / close -----------------------------------------------------------------------------------------------
  async function openEditor(project, opts = {}) {
    if (open && !(await confirmDiscard(['project-form', 'video-upload', 'media']))) return;
    panels.forEach((p) => p.reset());
    editing = project || null;
    dropPending();
    dropPendingVideo();
    removeRequested = false;
    removeVideoRequested = false;
    clearErrors();
    writeValues(project);
    if (!project && opts.workType && typeFieldsReady()) el('projectWorkType').value = opts.workType; // new item in a typed section
    if (!project) el('projectCategory').value = WORK_TYPES[el('projectWorkType').value] || '';
    lastDefaultCategory = el('projectCategory').value;
    applyRatio();
    $('#projectId').value = project?.id || '';
    $('#formTitle').textContent = project ? 'Edit project' : 'New project';
    el('saveProjectBtn').textContent = 'Save';
    open = true;
    assets.resetChanges();
    videoPanel.resetChanges();
    refreshAssets(true);
    renderImage();
    updateCounters();
    renderPreview();
    baseline = snapshot();
    syncDirtyBadge();
    showEditor();
    $('#formTitle').focus();
  }

  async function close({ force = false } = {}) {
    if (!open) return true;
    if (!force && !(await confirmDiscard(['project-form', 'video-upload', 'media']))) return false;
    open = false;
    dropPending();
    dropPendingVideo();
    editing = null;
    panels.forEach((p) => p.reset());
    assetsKey = '';
    assets.show({ project: null, workType: '', ready: false });
    videoPanel.show({ project: null, workType: '', ready: false });
    componentPanel.show({ project: null, workType: '', ready: false });
    showList();
    // Images are saved as they change, so the list may need a refresh (cover, counts).
    if (needsReload || assets.hasChanges() || videoPanel.hasChanges()) { needsReload = false; assets.resetChanges(); videoPanel.resetChanges(); await onSaved(); }
    return true;
  }

  // Keeps the single role='cover' row in portfolio_assets in sync with the cover input.
  async function saveCoverAsset(projectId, coverUrl, title) {
    const existing = await run(() => client.from('portfolio_assets')
      .select('id')
      .eq('portfolio_project_id', projectId)
      .eq('media_kind', 'image')
      .eq('role', 'cover'));
    if (!coverUrl) {
      if (existing?.length) {
        await run(() => client.from('portfolio_assets').delete().in('id', existing.map((r) => r.id)));
      }
      return;
    }
    const base = (window.BELAL_PORTFOLIO_CONFIG?.supabaseUrl || '').replace(/\/+$/, '');
    const prefix = `${base}/storage/v1/object/public/portfolio-images/`;
    const isBucket = base && coverUrl.startsWith(prefix);
    const absUrl = /^https:\/\//i.test(coverUrl)
      ? coverUrl
      : `${window.location.origin}/${coverUrl.replace(/^\/+/, '')}`;
    const row = {
      portfolio_project_id: projectId,
      media_kind: 'image',
      role: 'cover',
      bucket: isBucket ? 'portfolio-images' : null,
      storage_path: isBucket ? decodeURIComponent(coverUrl.slice(prefix.length)) : null,
      external_url: isBucket ? null : absUrl,
      alt_text: String(title || '').slice(0, 300),
      sort_order: 0,
    };
    if (existing?.length) {
      await run(() => client.from('portfolio_assets').update(row).eq('id', existing[0].id));
    } else {
      await run(() => client.from('portfolio_assets').insert(row));
    }
  }

  // Keeps the single video role='cover' row in portfolio_assets in sync.
  async function saveCoverVideoAsset(projectId, upload, title) {
    const existing = await run(() => client.from('portfolio_assets')
      .select('id, bucket, storage_path')
      .eq('portfolio_project_id', projectId)
      .eq('media_kind', 'video')
      .eq('role', 'cover'));
    if (!upload) {
      if (existing?.length) {
        await run(() => client.from('portfolio_assets').delete().in('id', existing.map((r) => r.id)));
        await removeAssetObjects(existing.filter((r) => r.bucket && r.storage_path));
      }
      return;
    }
    const row = {
      portfolio_project_id: projectId,
      media_kind: 'video',
      role: 'cover',
      bucket: upload.bucket,
      storage_path: upload.path,
      external_url: null,
      mime_type: upload.mimeType || null,
      byte_size: upload.byteSize || null,
      alt_text: String(title || '').slice(0, 300),
      sort_order: 0,
    };
    if (existing?.length) {
      await run(() => client.from('portfolio_assets').update(row).eq('id', existing[0].id));
      await removeAssetObjects(existing.filter((r) => r.bucket && r.storage_path));
    } else {
      await run(() => client.from('portfolio_assets').insert(row));
    }
  }

  // ---- save -------------------------------------------------------------------------------------------------------
  async function save(event) {
    event.preventDefault();
    if (saving) return;
    clearErrors();
    const { errors, value } = validateProject(currentForValidation());
    const failing = Object.keys(errors);
    if (failing.length) {
      failing.forEach((field) => setError(field, errors[field]));
      const summary = el('formErrorSummary');
      summary.textContent = `Fix ${failing.length} field${failing.length === 1 ? '' : 's'} before saving: ${failing.map((f) => ({ title: 'title', category: 'category', summary: 'description', image_url: 'image', project_url: 'project URL', github_url: 'GitHub URL', android_url: 'Android link', android_lite_url: 'Android Lite link', status: 'status', work_type: 'type', slug: 'slug' }[f])).join(', ')}.`;
      summary.hidden = false;
      el(FIELDS[failing[0]]).focus();
      return;
    }

    const mediaProblem = componentPanel.validate();
    if (mediaProblem) {
      const summary = el('formErrorSummary');
      summary.textContent = mediaProblem;
      summary.hidden = false;
      summary.scrollIntoView({ block: 'center' });
      return;
    }

    saving = true;
    const button = el('saveProjectBtn');
    setBusy(button, true, 'Saving…');
    let uploadedPath = null;
    let failed = false;
    const previousImage = editing?.image_url || null;
    const wasNew = !editing;

    try {
      let coverUrl = removeRequested ? null : (value.image_url || null);
      if (pendingFile) {
        const uploaded = await uploadProjectImage(pendingFile);
        uploadedPath = uploaded.path;
        coverUrl = uploaded.url;
      }
      delete value.image_url; // covers live in portfolio_assets now

      // Stay a draft until the media is up, so a failed upload never publishes an empty item.
      const holdPublish = value.is_published && mediaPending() && !editing?.is_published;
      const row = holdPublish ? { ...value, is_published: false } : value;
      const projects = getProjects();
      let id = editing?.id;
      if (editing) {
        // .select() so that a silently denied update (0 rows) is reported, not ignored.
        const rows = await run(() => client.from(TABLE).update(row).eq('id', id).select('id'));
        if (!rows.length) throw new Error('The project was not updated. It may have been deleted, or you may not have permission.');
      } else {
        const rows = await run(() => client.from(TABLE).insert({ ...row, sort_order: topSortOrder(projects) }).select('id'));
        id = rows[0].id;
      }
      // From here a retry updates this row instead of inserting a second one.
      editing = { ...(editing || {}), ...row, id, image_url: previousImage };
      assetsKey = `${id}|${typeFieldsReady() ? el('projectWorkType').value : ''}`;
      needsReload = true;

      if (pendingFile || removeRequested || coverUrl !== previousImage) {
        await saveCoverAsset(id, coverUrl, value.title);
        editing.image_url = coverUrl;
        uploadedPath = null;
        dropPending();
        removeRequested = false;
        el('projectImage').value = coverUrl || '';
        renderImage();
        if (previousImage && previousImage !== coverUrl) {
          removeUnreferencedImages([previousImage], projects.filter((p) => p.id !== id));
        }
      }

      if (pendingVideoFile || removeVideoRequested) {
        let videoUpload = null;
        if (pendingVideoFile) {
          const uploaded = await uploadCoverVideo(pendingVideoFile, id);
          videoUpload = { ...uploaded, mimeType: pendingVideoFile.type, byteSize: pendingVideoFile.size };
        }
        await saveCoverVideoAsset(id, videoUpload, value.title);
        editing.cover_video_url = videoUpload ? videoUpload.url : null;
        dropPendingVideo();
        removeVideoRequested = false;
        renderImage();
      }

      for (const panel of panels) {
        if (panel.pending()) await panel.commit(editing);
      }
      if (holdPublish) {
        await run(() => client.from(TABLE).update({ is_published: true }).eq('id', id).select('id'));
      }

      baseline = snapshot(); // so closing does not ask about discarding
      saving = false;
      needsReload = false;
      toast(wasNew ? 'Project created.' : 'Project saved.', { kind: 'success' });
      // Best-effort deploy hook so static work detail pages rebuild on Vercel.
      client.auth.getSession().then(({ data }) => {
        const token = data?.session?.access_token;
        if (!token) return;
        fetch('/api/deploy/rebuild', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }).catch(() => {});
      await close({ force: true });
      await onSaved(id);
    } catch (error) {
      console.error('Project save failed', error);
      failed = true;
      if (uploadedPath) removeObjects([uploadedPath]);
      const message = `Could not finish saving: ${error.message} Your entries are kept. Press Retry.`;
      toast(message, { kind: 'error' });
      const summary = el('formErrorSummary');
      summary.textContent = message;
      summary.hidden = false;
    } finally {
      saving = false;
      setBusy(button, false);
      if (failed) button.textContent = 'Retry';
      syncDirtyBadge();
    }
  }

  // ---- draft kept across a session expiry -------------------------------------------------------------------------
  function stashDraft() {
    if (!open || !isDirty()) return;
    const store = safeStorage('session');
    try {
      store?.setItem(DRAFT_KEY, JSON.stringify({ id: editing?.id || null, values: readValues() }));
    } catch { /* storage unavailable: nothing to do */ }
  }

  function offerDraft() {
    const store = safeStorage('session');
    let draft = null;
    try { draft = JSON.parse(store?.getItem(DRAFT_KEY) || 'null'); } catch { draft = null; }
    if (!draft?.values) return;
    toast('You have an unsaved project from before your session ended.', {
      kind: 'info', timeout: 20000,
      action: {
        label: 'Restore',
        onClick: async () => {
          const original = draft.id ? getProjects().find((p) => p.id === draft.id) : null;
          if (draft.id && !original) { toast('That project no longer exists.', { kind: 'error' }); return; }
          await openEditor(original || null);
          writeValues({ ...draft.values, is_published: draft.values.is_published });
          el('projectPublished').checked = Boolean(draft.values.is_published);
          updateCounters();
          renderPreview();
          syncDirtyBadge();
          try { store.removeItem(DRAFT_KEY); } catch { /* ignore */ }
        },
      },
    });
    try { store.removeItem(DRAFT_KEY); } catch { /* ignore */ }
  }

  // ---- wiring ----------------------------------------------------------------------------------------------------------
  form.addEventListener('submit', save);
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  el('projectWorkType').addEventListener('change', () => {
    refreshAssets();
    applyRatio();
    const category = el('projectCategory');
    if (!category.value.trim() || category.value === lastDefaultCategory) {
      category.value = lastDefaultCategory = WORK_TYPES[el('projectWorkType').value] || '';
    }
    if (pendingFile && cropSource && croppedFor !== el('projectWorkType').value) crop(cropSource);
  });
  $('#recropBtn').addEventListener('click', recrop);
  el('imageThumb').addEventListener('click', () => imageFile.click());
  el('imageThumb').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); imageFile.click(); }
  });
  for (const [field, id] of Object.entries(FIELDS)) {
    if (!ERROR_IDS[field]) continue;
    el(id).addEventListener('blur', () => validateField(field));
  }
  el('projectImage').addEventListener('input', () => {
    // Typing a new link cancels an earlier "remove image".
    if (removeRequested) { removeRequested = false; renderImage(); }
  });
  $('#uploadBtn').addEventListener('click', () => imageFile.click());
  imageFile.addEventListener('change', () => { if (imageFile.files[0]) chooseFile(imageFile.files[0]); });
  const coverVideoFile = el('coverVideoFile');
  const coverVideoDrop = el('coverVideoDrop');
  if (el('uploadCoverVideoBtn') && coverVideoFile) {
    el('uploadCoverVideoBtn').addEventListener('click', () => coverVideoFile.click());
  }
  if (coverVideoFile) {
    coverVideoFile.addEventListener('change', () => { if (coverVideoFile.files[0]) chooseFile(coverVideoFile.files[0]); });
  }
  if (coverVideoDrop && coverVideoFile) {
    coverVideoDrop.addEventListener('click', (e) => {
      if (e.target.closest('video') && !el('videoPreview')?.hidden) return;
      coverVideoFile.click();
    });
    coverVideoDrop.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); coverVideoFile.click(); }
    });
    coverVideoDrop.addEventListener('dragover', (e) => { e.preventDefault(); e.currentTarget.classList.add('is-over'); });
    coverVideoDrop.addEventListener('dragleave', (e) => e.currentTarget.classList.remove('is-over'));
    coverVideoDrop.addEventListener('drop', (e) => {
      e.preventDefault();
      e.currentTarget.classList.remove('is-over');
      if (e.dataTransfer?.files?.[0]) chooseFile(e.dataTransfer.files[0]);
    });
  }
  $('#removeImageBtn').addEventListener('click', removeImage);
  if (el('capturePosterBtn')) el('capturePosterBtn').addEventListener('click', setPosterFromVideo);
  if (el('removeCoverVideoBtn')) el('removeCoverVideoBtn').addEventListener('click', removeCoverVideo);
  el('imageThumb').addEventListener('dragover', (e) => { e.preventDefault(); e.currentTarget.classList.add('is-over'); });
  el('imageThumb').addEventListener('dragleave', (e) => e.currentTarget.classList.remove('is-over'));
  el('imageThumb').addEventListener('drop', (e) => {
    e.preventDefault();
    e.currentTarget.classList.remove('is-over');
    if (e.dataTransfer?.files?.[0]) chooseFile(e.dataTransfer.files[0]);
  });
  el('imagePreview').addEventListener('error', () => {
    if (!pendingFile) setError('image_url', 'This image could not be loaded. Check the link.');
  });
  el('imagePreview').addEventListener('load', () => {
    if (!pendingFile) setError('image_url', '');
    // Flexible types: the editor's cover box and preview follow the image itself.
    const { naturalWidth, naturalHeight } = el('imagePreview');
    if (CROP_CHOICES[el('projectWorkType').value] && naturalHeight) {
      el('projectEditorView').style.setProperty('--cover-ratio', `${naturalWidth} / ${naturalHeight}`);
    } else applyRatio();
  });
  $('#backToListBtn').addEventListener('click', () => close());
  $('#cancelEditBtn').addEventListener('click', () => close());

  return {
    open: openEditor,
    close,
    isOpen: () => open,
    setCategories: () => {},
    stashDraft,
    offerDraft,
    limits: { LIMITS, IMAGE_MAX_BYTES },
  };
}
