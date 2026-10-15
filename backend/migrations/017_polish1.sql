-- polish1 (D72): the corporation chain Head office -> zone -> Field, and departments for Field staff.
-- 1. Every Field user belongs to one department (data/org/departments.json id): revenue | electrical | town_planning.
--    A work order is assigned only to a Field user of its own department (checked by the API).
-- 2. A work order goes to a ZONE first ('zone' = "With the zonal office"); the zonal office then assigns it to one of its
--    Field staff ('assigned'). 'open' stays for an order made while its area is still in the "Unassigned" zone.
-- 3. The field visit keeps the quick choices of "Different" (more floors, shop <-> house, bigger, other) as field_details.
alter table users add column if not exists department text;
alter table users drop constraint if exists users_department_check;
alter table users add constraint users_department_check
    check (department is null or department in ('revenue', 'electrical', 'town_planning'));
update users set department = 'revenue' where role = 'field' and department is null;   -- the D69 / D71 Field users: Revenue
alter table users drop constraint if exists users_field_department;
alter table users add constraint users_field_department check (role <> 'field' or department is not null);

alter table work_orders drop constraint if exists work_orders_status_check;
alter table work_orders add constraint work_orders_status_check check (status in
    ('open', 'zone', 'assigned', 'visited', 'notice_drafted', 'fixed', 'closed', 'no_issue'));
alter table work_orders add column if not exists zone_assigned_by int references users(id) on delete set null;
alter table work_orders add column if not exists zone_assigned_at timestamptz;
alter table work_orders add column if not exists field_details jsonb;
