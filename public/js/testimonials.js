// Home page testimonials: lists approved ones and submits new ones for review.
// All text is written with textContent. RLS keeps unapproved rows private.
(function () {
  const section = document.getElementById('testimonial');
  if (!section) return;
  const form = section.querySelector('form');
  const list = section.querySelector('[data-testimonial-list]');
  const status = section.querySelector('[data-testimonial-status]');
  const button = form.querySelector('button[type="submit"]');
  const dialog = section.querySelector('dialog');
  const success = section.querySelector('[data-testimonial-success]');
  const counter = section.querySelector('[data-testimonial-counter]');
  const config = window.BELAL_PORTFOLIO_CONFIG || {};

  const count = () => { counter.textContent = `${form.elements.testimony.value.length} / 600`; };
  form.addEventListener('input', count);

  function openDialog() {
    if (dialog.open) return;
    form.hidden = false;
    success.hidden = true;
    say('');
    count();
    dialog.showModal();
    form.elements.writer_name.focus();
  }
  section.querySelectorAll('[data-testimonial-open]').forEach((b) => b.addEventListener('click', openDialog));
  section.querySelectorAll('[data-testimonial-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // Close here: the mailto popup script in plugins.js otherwise swallows Escape.
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (window.location.hash === '#testimonial') history.replaceState(null, '', window.location.pathname + window.location.search);
  });
  const fromHash = () => {
    if (window.location.hash !== '#testimonial') return;
    section.scrollIntoView();
    openDialog();
  };
  window.addEventListener('hashchange', fromHash);
  window.addEventListener('load', () => setTimeout(fromHash, 100));

  function say(message, isError) {
    status.textContent = message;
    status.classList.toggle('is-error', Boolean(isError));
  }

  if (!window.supabase || !config.supabaseUrl || !config.publishableKey) {
    button.disabled = true;
    say('The form is unavailable right now. Please try again later.', true);
    return;
  }
  const client = window.supabase.createClient(config.supabaseUrl, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'testimonials' },
  });

  const LONG = 260; // characters before a quote is folded

  function translated(node, key) {
    node.dataset.i18n = key; // the language toggle updates it from here on
    node.textContent = window.BELAL_I18N?.t(key) || (key === 'tm.more' ? 'Read more' : 'Show less');
  }

  function card(row) {
    const li = document.createElement('li');
    const quote = document.createElement('blockquote');
    quote.dir = 'auto';
    quote.textContent = row.testimony;
    const more = document.createElement('button');
    if (row.testimony.length > LONG) {
      li.classList.add('is-folded');
      more.type = 'button';
      more.className = 'tm-more';
      more.setAttribute('aria-expanded', 'false');
      translated(more, 'tm.more');
      more.addEventListener('click', () => {
        const open = !li.classList.toggle('is-folded');
        more.setAttribute('aria-expanded', String(open));
        translated(more, open ? 'tm.less' : 'tm.more');
        window.ScrollTrigger?.refresh();
      });
    }
    const who = document.createElement('p');
    who.className = 'tm-who';
    who.dir = 'auto';
    const avatar = document.createElement('i');
    avatar.className = 'tm-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = [...row.writer_name.trim()][0]?.toUpperCase() || '?';
    const text = document.createElement('span');
    text.className = 'tm-who__text';
    const name = document.createElement('strong');
    name.textContent = row.writer_name;
    text.appendChild(name);
    if (row.relationship) {
      const rel = document.createElement('span');
      rel.textContent = row.relationship;
      text.appendChild(rel);
    }
    who.append(avatar, text);
    li.append(quote, ...(more.type === 'button' ? [more] : []), who);
    return li;
  }

  window.BELAL_TESTIMONIALS_READY = client.from('portfolio_testimonials')
    .select('writer_name, testimony, relationship')
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(12)
    .then(({ data, error }) => {
      if (error || !data || !data.length) return;
      list.replaceChildren(...data.map(card));
      list.hidden = false;
      section.classList.add('has-testimonials');
      section.querySelector('[data-testimonial-invite]').hidden = true;
      section.querySelector('.tm-head [data-testimonial-open]').hidden = false;
    });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    const read = (key) => String(fields.get(key) || '').trim();
    if (read('website')) return; // honeypot: people never see this field
    const row = { writer_name: read('writer_name'), testimony: read('testimony'), relationship: read('relationship') || null };
    if (row.writer_name.length < 2) return say('Please enter your name.', true);
    if (row.testimony.length < 10) return say('Please write at least 10 characters.', true);

    button.disabled = true;
    say('Sending…');
    try {
      const { error } = await client.from('portfolio_testimonials').insert(row);
      if (error) throw error;
      form.reset();
      count();
      say('');
      form.hidden = true;
      success.hidden = false;
      success.querySelector('h3').focus();
    } catch (error) {
      console.warn('Testimonial submission failed', error);
      say('Could not send it. Please try again later.', true);
    } finally {
      button.disabled = false;
    }
  });
})();
