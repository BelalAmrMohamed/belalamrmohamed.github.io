/* ===================================================================
 * Luther 1.0.0 - Main JS
 *
 * ------------------------------------------------------------------- */

(function(html) {

    "use strict";

    html.className = html.className.replace(/\bno-js\b/g, '') + ' js ';



   /* Animations
    * -------------------------------------------------- */
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Honour /#about, /#contact ... from other pages. Async content above the target
    // changes its position, so re-align until the visitor takes over.
    function followHash() {
        const id = window.location.hash.slice(1);
        const target = id && id !== 'testimonial' && document.getElementById(id);
        if (!target) {
            if (!id) window.scrollTo(0, 0);
            return;
        }
        let moved = false;
        ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function(type) {
            window.addEventListener(type, function() { moved = true; }, { once: true, passive: true });
        });
        const go = function() { if (!moved) target.scrollIntoView({ behavior: 'auto' }); };
        go();
        [window.BELAL_PORTFOLIO_PROJECTS_READY, window.BELAL_TESTIMONIALS_READY].forEach(function(ready) {
            if (ready) ready.then(go, go);
        });
    }

    const tl = anime.timeline( {
        easing: 'easeOutCubic',
        duration: 350,
        autoplay: false
    })
    .add({
        targets: '#loader',
        opacity: 0,
        duration: 200,
        begin: followHash
    })
    .add({
        targets: '#preloader',
        opacity: 0,
        duration: 200,
        complete: function(anim) {
            const el = document.querySelector("#preloader");
            if (el) {
                el.style.visibility = "hidden";
                el.style.display = "none";
            }
        }
    })
    .add({
        targets: '.s-header',
        translateY: [-24, 0],
        opacity: [0, 1]
    }, '-=100')
    .add({
        targets: [ '.s-intro .text-pretitle', '.s-intro .text-huge-title'],
        translateX: [24, 0],
        opacity: [0, 1],
        delay: anime.stagger(60)
    }, '-=300')
    .add({
        targets: '.circles span',
        keyframes: [
            {opacity: [0, .3]},
            {opacity: [.3, .1]}
        ],
        delay: anime.stagger(40, {direction: 'reverse'})
    }, '-=250')
    .add({
        targets: '.intro-social li',
        translateX: [-24, 0],
        opacity: [0, 1],
        delay: anime.stagger(40, {direction: 'reverse'})
    }, '-=500')
    .add({
        targets: '.intro-scrolldown',
        translateY: [24, 0],
        opacity: [0, 1]
    }, '-=300');



   /* Preloader
    * -------------------------------------------------- */
    const ssPreloader = function() {

        const preloader = document.querySelector('#preloader');
        
        const reveal = function() {
            const htmlEl = document.querySelector('html');
            if (htmlEl.classList.contains('ss-loaded')) return;
            htmlEl.classList.remove('ss-preload');
            htmlEl.classList.add('ss-loaded');

            document.querySelectorAll('.ss-animated').forEach(function(item){
                item.classList.remove('ss-animated');
            });

            if (reducedMotion || !preloader) {
                followHash();
                if (preloader) preloader.style.display = 'none';
                tl.seek(tl.duration);
            } else {
                tl.play();
            }
            // Keep a stalled intro animation from blocking the page.
            if (preloader) {
                window.setTimeout(function() {
                    if (preloader.style.display !== 'none') {
                        preloader.style.opacity = '0';
                        preloader.style.visibility = 'hidden';
                        preloader.style.display = 'none';
                    }
                }, 1200);
            }
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', reveal, { once: true });
        } else {
            reveal();
        }
        window.addEventListener('load', reveal, { once: true });

        // force page scroll position to top at page refresh
        // window.addEventListener('beforeunload' , function () {
        //     // window.scrollTo(0, 0);
        // });

    }; // end ssPreloader


   /* Mobile Menu
    * ---------------------------------------------------- */ 
    const ssMobileMenu = function() {

        const toggleButton = document.querySelector('.mobile-menu-toggle');
        const mainNavWrap = document.querySelector('.main-nav-wrap');
        const siteBody = document.querySelector("body");

        if (!(toggleButton && mainNavWrap)) return;

        toggleButton.addEventListener('click', function(event) {
            event.preventDefault();
            toggleButton.classList.toggle('is-clicked');
            siteBody.classList.toggle('menu-is-open');
        });

        mainNavWrap.querySelectorAll('.main-nav a:not(.nav-trigger)').forEach(function(link) {
            link.addEventListener("click", function(event) {

                // at 800px and below
                if (window.matchMedia('(max-width: 800px)').matches) {
                    toggleButton.classList.toggle('is-clicked');
                    siteBody.classList.toggle('menu-is-open');
                }
            });
        });

        window.addEventListener('resize', function() {

            // above 800px
            if (window.matchMedia('(min-width: 801px)').matches) {
                if (siteBody.classList.contains('menu-is-open')) siteBody.classList.remove('menu-is-open');
                if (toggleButton.classList.contains("is-clicked")) toggleButton.classList.remove("is-clicked");
            }
        });

    }; // end ssMobileMenu


   /* Highlight active menu link on pagescroll
    * ------------------------------------------------------ */
    const ssScrollSpy = function() {

        const sections = document.querySelectorAll(".target-section");

        // Add an event listener listening for scroll
        window.addEventListener("scroll", navHighlight);

        function navHighlight() {
        
            // Get current scroll position
            let scrollY = window.pageYOffset;
        
            // Loop through sections to get height(including padding and border), 
            // top and ID values for each
            sections.forEach(function(current) {
                const sectionHeight = current.offsetHeight;
                const sectionTop = current.offsetTop - 50;
                const sectionId = current.getAttribute("id");
            
               /* If our current scroll position enters the space where current section 
                * on screen is, add .current class to parent element(li) of the thecorresponding 
                * navigation link, else remove it. To know which link is active, we use 
                * sectionId variable we are getting while looping through sections as 
                * an selector
                */
                const navLink = document.querySelector(".main-nav a[href*=" + sectionId + "]");
                if (!navLink) return;
                if (scrollY > sectionTop && scrollY <= sectionTop + sectionHeight) {
                    navLink.parentNode.classList.add("current");
                } else {
                    navLink.parentNode.classList.remove("current");
                }
            });
        }

    }; // end ssScrollSpy


   /* Animate elements if in viewport
    * ------------------------------------------------------ */
    const ssViewAnimate = function() {

        const blocks = Array.from(document.querySelectorAll("[data-animate-block]"));
        let queued = false;

        // Reveals every block that is on screen OR already scrolled past, so a fast
        // scroll or a hash jump can never leave content invisible.
        function reveal() {
            queued = false;
            blocks.forEach(function(block) {
                if (block.classList.contains('ss-animated')) return;
                const rect = block.getBoundingClientRect();
                if (rect.top > window.innerHeight * 0.95) return;
                if (rect.bottom > 0 && !reducedMotion) {
                    const items = block.querySelectorAll('[data-animate-el]');
                    items.forEach(function(item, i) { item.style.transitionDelay = Math.min(i * 60, 360) + 'ms'; });
                    window.setTimeout(function() {
                        items.forEach(function(item) { item.style.transitionDelay = ''; });
                    }, 800);
                }
                block.classList.add('ss-animated');
            });
        }
        function schedule() {
            if (!queued) { queued = true; window.requestAnimationFrame(reveal); }
        }

        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
        window.addEventListener('load', schedule);
        if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);

    }; // end ssViewAnimate


   /* Swiper
    * ------------------------------------------------------ */ 
    const ssSwiper = function() {

        const mySwiper = new Swiper('.swiper-container', {

            slidesPerView: 1,
            pagination: {
                el: '.swiper-pagination',
                clickable: true,
            },
            breakpoints: {
                // when window width is > 400px
                401: {
                    slidesPerView: 1,
                    spaceBetween: 20
                },
                // when window width is > 800px
                801: {
                    slidesPerView: 2,
                    spaceBetween: 32
                },
                // when window width is > 1200px
                1201: {
                    slidesPerView: 2,
                    spaceBetween: 80
                }
            }
         });

    }; // end ssSwiper


   /* Lightbox
    * ------------------------------------------------------ */
    const ssLightbox = function() {

        const bindFolioLinks = function() {
            const folioLinks = document.querySelectorAll('.folio-list__item-link');
            if (!folioLinks.length) return;

            const modals = [];

            folioLinks.forEach(function(link) {
                const modalbox = link.getAttribute('href');
                const modalElement = document.querySelector(modalbox);
                if (!modalElement) return;

                let instance = basicLightbox.create(
                    modalElement,
                    {
                        onShow: function(instance) {
                            document.addEventListener("keydown", function(event) {
                                event = event || window.event;
                                if (event.keyCode === 27) {
                                    instance.close();
                                }
                            });
                        }
                    }
                );
                modals.push(instance);
            });

            folioLinks.forEach(function(link, index) {
                link.addEventListener("click", function(event) {
                    event.preventDefault();
                    if (modals[index]) {
                        modals[index].show();
                    }
                });
            });
        };

        bindFolioLinks();
        window.initializePortfolioLightbox = bindFolioLinks;

    };  // end ssLightbox


   /* Alert boxes
    * ------------------------------------------------------ */
    const ssAlertBoxes = function() {

        const boxes = document.querySelectorAll('.alert-box');
  
        boxes.forEach(function(box){

            box.addEventListener('click', function(event) {
                if (event.target.matches(".alert-box__close")) {
                    event.stopPropagation();
                    event.target.parentElement.classList.add("hideit");

                    setTimeout(function(){
                        box.style.display = "none";
                    }, 500)
                }    
            });

        })

    }; // end ssAlertBoxes


   /* Smoothscroll
    * ------------------------------------------------------ */
    const ssMoveTo = function(){

        const easeFunctions = {
            easeInQuad: function (t, b, c, d) {
                t /= d;
                return c * t * t + b;
            },
            easeOutQuad: function (t, b, c, d) {
                t /= d;
                return -c * t* (t - 2) + b;
            },
            easeInOutQuad: function (t, b, c, d) {
                t /= d/2;
                if (t < 1) return c/2*t*t + b;
                t--;
                return -c/2 * (t*(t-2) - 1) + b;
            },
            easeInOutCubic: function (t, b, c, d) {
                t /= d/2;
                if (t < 1) return c/2*t*t*t + b;
                t -= 2;
                return c/2*(t*t*t + 2) + b;
            }
        }

        const triggers = document.querySelectorAll('.smoothscroll');
        
        const moveTo = new MoveTo({
            tolerance: 0,
            duration: 1200,
            easing: 'easeInOutCubic',
            container: window
        }, easeFunctions);

        triggers.forEach(function(trigger) {
            moveTo.registerTrigger(trigger);
        });

    }; // end ssMoveTo


   /* Initialize
    * ------------------------------------------------------ */
    (function ssInit() {

        ssPreloader();
        ssMobileMenu();
        ssScrollSpy();
        // The home page uses js/home-motion.js for reveals and smooth scrolling.
        const ownsMotion = !document.body.hasAttribute('data-scroll-motion');
        if (ownsMotion) ssViewAnimate();
        ssSwiper();
        ssLightbox();
        ssAlertBoxes();
        if (ownsMotion) ssMoveTo();

    })();

})(document.documentElement);