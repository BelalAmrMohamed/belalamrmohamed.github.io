-- Update local portfolio cover/asset URLs from .jpg/.jpeg to .webp
-- after converting public/images/portfolio/**/*.jpg to WebP.
-- (portfolio_projects.image_url was retired in 20261223000300; covers now
-- live in public.portfolio_assets.external_url.)
update public.portfolio_assets
set external_url = regexp_replace(external_url, '\.jpe?g$', '.webp', 'i')
where external_url ~* '^(https://belal-amr\.vercel\.app)?/?images/portfolio/.+\.jpe?g$';
