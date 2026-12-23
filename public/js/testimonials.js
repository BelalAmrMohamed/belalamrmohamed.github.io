// Home page testimonials: lists approved ones and submits new ones for review.
// All text is written with textContent. RLS keeps unapproved rows private.
(function () {
  const section = document.getElementById('testimonial');
  if (!section) return;
  const form = section.querySelector('form');
  const list = section.querySelector('[data-testimonial-list]');
  const status = section.querySelector('[data-testimonial-status]');
  const button = form.querySelector('button[type="submit"]');
  const config = window.BELAL_PORTFOLIO_CONFIG || {};

  // Shared links (/#testimonial): the intro animation scrolls to the top, so scroll back.
  if (window.location.hash === '#testimonial') {
    window.addEventListener('load', () => setTimeout(() => section.scrollIntoView(), 400));
  }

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

  function card(row) {
    const li = document.createElement('li');
    const quote = document.createElement('blockquote');
    quote.dir = 'auto';
    quote.textContent = row.testimony;
    const who = document.createElement('p');
    who.className = 'tm-who';
    who.dir = 'auto';
    const name = document.createElement('strong');
    name.textContent = row.writer_name;
    who.appendChild(name);
    if (row.relationship) {
      const rel = document.createElement('span');
      rel.textContent = row.relationship;
      who.appendChild(rel);
    }
    li.append(quote, who);
    return li;
  }

  client.from('portfolio_testimonials')
    .select('writer_name, testimony, relationship')
    .eq('status', 'approved')
    .order('created_at', { ascending: false })
    .limit(12)
    .then(({ data, error }) => {
      if (error || !data || !data.length) return;
      list.replaceChildren(...data.map(card));
      list.hidden = false;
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
      say('Thank you! Your testimonial will appear after review.');
    } catch (error) {
      console.warn('Testimonial submission failed', error);
      say('Could not send it. Please try again later.', true);
    } finally {
      button.disabled = false;
    }
  });
})();
