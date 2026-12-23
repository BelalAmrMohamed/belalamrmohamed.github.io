// Home page only: Lenis smooth scrolling and one scroll-linked effect per section.
// Only transform and opacity are animated, and nothing starts fully transparent,
// so content stays readable however fast the page is scrolled.
(function () {
  const { gsap, ScrollTrigger, Lenis } = window;
  if (!gsap || !ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  const PANELS = 'dialog, .basicLightbox, .mailtoui-modal, .main-nav-wrap, .ai-agent-widget, .ai-agent-overlay';
  const mm = gsap.matchMedia();

  // Smooth scrolling. Reverted automatically if reduced motion is switched on.
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    if (!Lenis) return undefined;
    const lenis = new Lenis({
      duration: 0.8,
      allowNestedScroll: true,
      prevent: (node) => Boolean(node.matches && node.matches(PANELS)),
    });
    const tick = (time) => lenis.raf(time * 1000);
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    function onClick(event) {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest && event.target.closest('a[href*="#"]');
      if (!link || link.target === '_blank') return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname) return;
      const id = url.hash.slice(1);
      const target = id && id !== 'testimonial' && document.getElementById(id); // #testimonial opens a dialog
      if (!target || target.closest('[hidden]')) return;
      event.preventDefault();
      history.pushState(null, '', url.hash);
      lenis.scrollTo(target);
      if (event.detail === 0) { // keyboard: move focus along with the view
        target.setAttribute('tabindex', '-1');
        target.focus({ preventScroll: true });
      }
    }
    document.addEventListener('click', onClick);

    return () => {
      document.removeEventListener('click', onClick);
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  });

  const effects = gsap.matchMedia();
  function build() {
    effects.add({
      motion: '(prefers-reduced-motion: no-preference)',
      phone: '(max-width: 800px)',
      wide: '(min-width: 801px)',
    }, (context) => {
      const { motion, phone } = context.conditions;
      if (!motion) return;

      // Each element is scrubbed from `from` to its natural state as it enters.
      function enter(selector, from, end = 'top 72%') {
        gsap.utils.toArray(selector).forEach((element, index) => {
          const vars = phone ? { y: 20, opacity: 0.6 } : from(index);
          gsap.from(element, {
            ...vars,
            ease: 'none',
            scrollTrigger: { trigger: element, start: 'clamp(top bottom)', end: `clamp(${end})`, scrub: true },
          });
        });
      }

      // intro: drifts away as you leave it (.intro-content is not touched by the load animation)
      gsap.to('#intro .intro-content', {
        y: phone ? 30 : 90, opacity: 0.3, ease: 'none',
        scrollTrigger: { trigger: '#intro', start: 'top top', end: 'bottom top', scrub: true },
      });
      // about: photo and text move against each other
      enter('#about .about-info__pic', () => ({ y: 56, scale: 0.94, opacity: 0.5 }), 'top 55%');
      enter('#about .about-info__text', () => ({ x: 40, opacity: 0.4 }));
      // expertise: lines slide in from alternating sides
      enter('#about .skills-list li', (i) => ({ x: i % 2 ? 40 : -40, opacity: 0.4 }));
      // experience: cards rise
      enter('#about .xp-grid:not(.xp-grid--one) .xp-card', (i) => ({ y: 40 + i * 16, opacity: 0.45 }), 'top 75%');
      // education: card slides from the start edge
      enter('#about .xp-grid--one .xp-card', () => ({ x: -48, opacity: 0.45 }));
      // featured works: tiles scale up
      enter('#works .work-browse li, #works .folio-list > li', () => ({ scale: 0.93, opacity: 0.5 }), 'top 75%');
      // testimonials
      enter('#testimonial .tm-head', () => ({ x: -32, opacity: 0.5 }));
      enter('#testimonial .tm-list > li, #testimonial .tm-invite', (i) => ({ y: 28 + (i % 3) * 14, opacity: 0.5 }), 'top 78%');
      // contact
      enter('#contact .contact-top', () => ({ scale: 0.95, opacity: 0.45 }));
      enter('#contact .contact-block', (i) => ({ y: 24 + i * 12, opacity: 0.5 }), 'top 92%');
    });
  }

  // Cards are replaced when Supabase content arrives, so rebuild and re-measure.
  function rebuild() {
    effects.revert();
    build();
    ScrollTrigger.refresh();
  }
  build();
  [window.BELAL_PORTFOLIO_PROJECTS_READY, window.BELAL_TESTIMONIALS_READY].forEach((ready) => {
    if (ready) ready.then(rebuild, rebuild);
  });

  // Images and settings text can change the page height later.
  let timer = 0;
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => ScrollTrigger.refresh(), 200);
    }).observe(document.querySelector('.s-content'));
  }
})();
