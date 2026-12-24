-- Rollback for 20261224162522_grant_service_role_mcp_access.sql
revoke insert, update on public.portfolio_projects from service_role;
revoke select, insert, update, delete on public.portfolio_component_variants from service_role;
revoke select, insert, update, delete on public.portfolio_component_files from service_role;
revoke select on public.portfolio_testimonials from service_role;
