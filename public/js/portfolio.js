import { createPreview } from './site/preview-dialog.js';
import { createWorkRenderer } from './site/work-render.js';
import { safeUrl, fetchComponentVariants } from './site/portfolio-repo.js';
import { openShowcase } from './site/showcase.js';
import { createCoverMedia } from './site/cover-media.js';
import { t } from './site/i18n.js';
import { typeKey, typeLabel } from './site/work-facts.js';

const config = window.BELAL_PORTFOLIO_CONFIG || {};
const listRoot = document.getElementById('portfolioList');
const dialog = document.getElementById('workDialog');
window.BELAL_PORTFOLIO_PROJECTS = null;

if (listRoot && dialog) {
  const renderWork = createWorkRenderer();

  const preview = createPreview(dialog, { render: renderWork, showNav: false });

  function createProjectCard(project, index, allProjects) {
    const item = document.createElement('li');
    item.className = 'folio-list__item column';

    const openLink = document.createElement('a');
    openLink.className = 'folio-list__item-link';
    openLink.href = safeUrl(project.project_url) || safeUrl(project.github_url) || '#workDialog';
    openLink.addEventListener('click', (event) => {
      event.preventDefault();
      const fallback = () => preview.open(allProjects, index, openLink);
      if (project.work_type !== 'ui_component') {
        fallback();
        return;
      }
      const variants = fetchComponentVariants([project.id]).then((byProject) => byProject[project.id] || []);
      openShowcase(project, variants, { onUnavailable: fallback });
    });

    const picture = document.createElement('div');
    picture.className = 'folio-list__item-pic';
    const media = createCoverMedia({
      imageUrl: safeUrl(project.image_url, { allowRelative: true }) || (project.cover_video_url ? null : 'images/portfolio/ns.webp'),
      videoUrl: safeUrl(project.cover_video_url, { allowRelative: false }) || null,
      alt: project.title || 'Portfolio project',
      lazy: true,
    });
    picture.appendChild(media);

    const text = document.createElement('div');
    text.className = 'folio-list__item-text';
    const category = document.createElement('div');
    category.className = 'folio-list__item-cat';
    category.dir = 'auto';
    category.textContent = project.category || 'Project';
    const title = document.createElement('div');
    title.className = 'folio-list__item-title';
    title.dir = 'auto';
    title.textContent = project.title || 'Untitled project';
    title.title = project.title || '';
    const key = typeKey(project);
    if (key) {
      const type = document.createElement('span');
      type.className = 'folio-list__item-type';
      type.dataset.i18n = key; // follows the language switch
      type.textContent = typeLabel(project);
      category.replaceChildren(type);
      // YouTube entries have no category of their own.
      if (project.category && project.work_type !== 'youtube_video') {
        const name = document.createElement('bdi');
        name.textContent = project.category;
        category.append(' · ', name);
      }
    }
    text.append(category, title);
    openLink.append(picture, text);
    item.appendChild(openLink);

    const projectUrl = safeUrl(project.project_url) || safeUrl(project.github_url);
    if (projectUrl) {
      const externalLink = document.createElement('a');
      externalLink.className = 'folio-list__proj-link';
      externalLink.href = projectUrl;
      externalLink.target = '_blank';
      externalLink.rel = 'noopener noreferrer';
      externalLink.title = `Open ${project.title || 'project'}`;
      externalLink.setAttribute('aria-label', `Open ${project.title || 'project'}`);
      externalLink.innerHTML = '<svg width="15" height="15" viewBox="0 0 15 15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M8.14645 3.14645C8.34171 2.95118 8.65829 2.95118 8.85355 3.14645L12.8536 7.14645C13.0488 7.34171 13.0488 7.65829 12.8536 7.85355L8.85355 11.8536C8.65829 12.0488 8.34171 12.0488 8.14645 11.8536C7.95118 11.6583 7.95118 11.3417 8.14645 11.1464L11.2929 8H2.5C2.22386 8 2 7.77614 2 7.5C2 7.22386 2.22386 7 2.5 7H11.2929L8.14645 3.85355C7.95118 3.65829 7.95118 3.34171 8.14645 3.14645Z" fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"/></svg>';
      item.appendChild(externalLink);
    }

    return item;
  }

  function renderProjects(projects) {
    listRoot.replaceChildren();
    listRoot.removeAttribute('aria-busy');
    projects.forEach((project, index) => {
      listRoot.appendChild(createProjectCard(project, index, projects));
    });

    if (!projects.length) {
      const empty = document.createElement('li');
      empty.className = 'portfolio-empty';
      empty.textContent = t('pv.empty_projects');
      listRoot.appendChild(empty);
    }
  }

  const SETTING_KEYS = [
    'site_title', 'site_tagline', 'about_bio',
    'contact_email', 'contact_github', 'contact_linkedin', 'contact_telegram', 'cv_url',
  ];
  const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  function applySettingHooks(settings) {
    document.querySelectorAll('[data-setting]').forEach((element) => {
      const value = (settings[element.dataset.setting] || '').trim();
      if (!value) return;
      element.textContent = value;
      if (element.dataset.setting === 'about_bio') element.style.whiteSpace = 'pre-line';
    });
    document.querySelectorAll('[data-setting-href]').forEach((element) => {
      const key = element.dataset.settingHref;
      const value = (settings[key] || '').trim();
      if (!value) return;
      if (key === 'contact_email') {
        if (EMAIL_PATTERN.test(value)) element.href = `mailto:${value}`;
        return;
      }
      const safe = safeUrl(value, { allowRelative: key === 'cv_url' });
      if (safe) element.href = safe;
    });
  }

  async function loadPublicSettings(client) {
    const { data, error } = await client
      .from('portfolio_settings')
      .select('key, value')
      .in('key', SETTING_KEYS);
    if (error) throw error;

    const settings = Object.fromEntries((data || []).map(({ key, value }) => [key, value]));
    if (settings.site_title) {
      document.querySelectorAll('[data-site-title]').forEach((element) => {
        element.textContent = settings.site_title;
      });
    }
    if (settings.site_tagline) {
      const description = document.querySelector('meta[name="description"]');
      if (description) description.content = settings.site_tagline;
      document.querySelectorAll('[data-site-tagline]').forEach((element) => {
        element.textContent = settings.site_tagline;
      });
    }
    applySettingHooks(settings);
  }

  async function loadFeaturedVideos(client) {
    try {
      const { data, error } = await client.from('youtube_videos')
        .select('youtube_video_id, title, thumbnail_url, sort_order')
        .eq('featured', true).eq('is_visible', true).eq('privacy_status', 'public')
        .order('sort_order', { ascending: true }).limit(12);
      if (error) throw error;
      return (data || []).filter((v) => VIDEO_ID.test(v.youtube_video_id || '')).map((v) => ({
        title: v.title,
        category: 'YouTube video',
        summary: '',
        work_type: 'youtube_video',
        youtube_video_id: v.youtube_video_id,
        image_url: /^https:\/\//.test(v.thumbnail_url || '') ? v.thumbnail_url : null,
        project_url: `https://www.youtube.com/watch?v=${v.youtube_video_id}`,
        github_url: null,
      }));
    } catch (e) { console.warn('Featured videos unavailable', e); return []; }
  }

  async function loadCoverUrls(client, projectIds) {
    if (!projectIds.length) return {};
    try {
      const { data, error } = await client
        .from('portfolio_assets')
        .select('portfolio_project_id, media_kind, role, bucket, storage_path, external_url, sort_order')
        .in('portfolio_project_id', projectIds)
        .order('sort_order', { ascending: true });
      if (error) throw error;
      const byProject = {};
      for (const a of data || []) (byProject[a.portfolio_project_id] ||= []).push(a);
      const resolveHit = (hit) => {
        if (!hit) return null;
        if (hit.external_url) return hit.external_url;
        if (hit.storage_path && hit.bucket && config.supabaseUrl) {
          const encoded = hit.storage_path.split('/').map(encodeURIComponent).join('/');
          return `${config.supabaseUrl}/storage/v1/object/public/${encodeURIComponent(hit.bucket)}/${encoded}`;
        }
        return null;
      };
      const out = {};
      for (const [id, list] of Object.entries(byProject)) {
        const imgs = list.filter((a) => a.media_kind === 'image');
        const hit = imgs.find((a) => a.role === 'cover')
          || imgs.find((a) => a.role === 'opengraph')
          || imgs.find((a) => a.role === 'poster')
          || imgs[0];
        const vid = list.find((a) => a.media_kind === 'video' && a.role === 'cover');
        out[id] = { imageUrl: resolveHit(hit), videoUrl: resolveHit(vid) };
      }
      return out;
    } catch (e) { console.warn('Cover assets unavailable', e); return {}; }
  }

  async function loadPortfolio() {
    if (!window.supabase || !config.supabaseUrl || !config.publishableKey) {
      console.error('Portfolio Supabase configuration is missing.');
      renderProjects([]);
      return;
    }

    const client = window.supabase.createClient(config.supabaseUrl, config.publishableKey);
    try {
      const [{ data, error }, videos] = await Promise.all([
        client
          .from('portfolio_projects')
          .select('id, title, summary, category, project_url, github_url, android_url, android_lite_url, status, work_type, slug, is_published')
          .eq('is_published', true)
          .neq('status', 'archived')
          .eq('status', 'featured')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
        loadFeaturedVideos(client),
      ]);
      loadPublicSettings(client).catch((settingsError) => {
        console.warn('Public settings failed to load', settingsError);
      });
      if (error) throw error;
      const projects = data || [];
      const covers = await loadCoverUrls(client, projects.map((p) => p.id));
      const withCovers = projects.map((p) => ({
        ...p,
        image_url: covers[p.id]?.imageUrl || null,
        cover_video_url: covers[p.id]?.videoUrl || null,
      }));
      window.BELAL_PORTFOLIO_PROJECTS = [...withCovers, ...(videos || [])];
      renderProjects(window.BELAL_PORTFOLIO_PROJECTS);
    } catch (error) {
      console.error('Public portfolio data failed to load', error);
      window.BELAL_PORTFOLIO_PROJECTS = null;
      renderProjects([]);
      const notice = document.createElement('p');
      notice.className = 'portfolio-empty';
      notice.textContent = 'Portfolio projects are temporarily unavailable.';
      listRoot.replaceChildren(notice);
    }
  }

  window.BELAL_PORTFOLIO_PROJECTS_READY = loadPortfolio();
}
