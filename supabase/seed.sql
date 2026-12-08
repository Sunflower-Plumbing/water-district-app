-- DEV SAMPLE DATA ONLY. Fake addresses at made-up points; replace with the
-- district's real service locations (e.g. exported from Master Meter).
insert into public.districts (slug, name, sms_prefix)
values ('district-7', 'Rural Water District 7 (dev sample)', 'RWD 7')
on conflict (slug) do nothing;

insert into public.service_locations (district_id, address_line, city, zip, external_ref, geom)
select d.id, v.address_line, 'Sampleville', '67000', v.ref,
       extensions.ST_SetSRID(extensions.ST_MakePoint(v.lng, v.lat), 4326)
from public.districts d
cross join (values
  ('101 Sample Rd',   'SAMPLE-001', -97.520, 38.520),
  ('115 Sample Rd',   'SAMPLE-002', -97.512, 38.522),
  ('130 Sample Rd',   'SAMPLE-003', -97.503, 38.524),
  ('2200 Test Ave',   'SAMPLE-004', -97.490, 38.510),
  ('2240 Test Ave',   'SAMPLE-005', -97.482, 38.508),
  ('3 Example Ln',    'SAMPLE-006', -97.530, 38.500),
  ('17 Example Ln',   'SAMPLE-007', -97.535, 38.495),
  ('900 Demo Hwy',    'SAMPLE-008', -97.470, 38.530)
) as v(address_line, ref, lng, lat)
where d.slug = 'district-7'
  and not exists (select 1 from public.service_locations sl where sl.external_ref = v.ref);
