-- Destroys every submitted testimonial.
drop table if exists public.portfolio_testimonials;
drop function if exists private.limit_pending_testimonials();
