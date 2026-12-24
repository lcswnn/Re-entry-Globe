-- Lets the site show when and where Space-Track says each object fell, beside the last prediction made before that.
-- Do not apply this until Space-Track has agreed; see "Open threads" in docs/re-entry-globe-design.md.
-- To hide them again: revoke select on fall_reports from web;
grant select on fall_reports to web;
