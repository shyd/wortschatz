alter table wortschatz.members
  add column may_rename boolean not null default false,
  add column name_number integer;
with numbered as (
  select id, row_number() over (partition by room, lower(name) order by animal) as ordinal
  from wortschatz.members where name <> ''
)
update wortschatz.members m set name_number=n.ordinal from numbered n where m.id=n.id;

alter table wortschatz.entries
  add column room text references wortschatz.rooms on delete cascade,
  add column color text not null default 'yellow' check (color in ('yellow','mint','pink','lavender','green','red')),
  add column positioned boolean not null default true;
update wortschatz.entries e set room=m.room from wortschatz.members m where e.member=m.id;
alter table wortschatz.entries alter column room set not null, alter column member drop not null;
create index on wortschatz.entries(room);

create or replace function public.kiste(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, wortschatz as $$
declare
 r rooms%rowtype; m members%rowtype; teacher boolean; secret text; digest bytea;
 animal_count constant int := 32; -- Number of distinct animals in lib/client.ts.
 animal_base int;
 new_name text; requested_color text;
 target uuid; slot int; px int; py int; changed boolean := false;
begin
 if action='create' then
   if char_length(trim(coalesce(payload->>'extra',''))) > 80 then raise exception 'EXTRA'; end if;
   secret := gen_random_uuid()::text;
   loop
     insert into rooms(code,motto,named,secret_hash,allow_handoff,extra)
     values(upper(left(replace(gen_random_uuid()::text,'-',''),8)),trim(payload->>'motto'),
       (payload->>'named')::boolean,sha256(convert_to(secret,'UTF8')),coalesce((payload->>'allow_handoff')::boolean,false),trim(coalesce(payload->>'extra','')))
     on conflict do nothing returning * into r;
     exit when found;
   end loop;
   return jsonb_build_object('code',r.code,'secret',secret);
 end if;
 -- Serialize mutations in a room, including reset versus submit and free-slot allocation.
 if action in ('info','read') then
   select * into r from rooms where code=upper(payload->>'code');
 else
   select * into r from rooms where code=upper(payload->>'code') for update;
 end if;
 if r.code is null or r.touched <= now()-interval '90 days' then raise exception 'GONE'; end if;
 if action='info' then return jsonb_build_object('motto',r.motto,'named',r.named); end if;
 digest := sha256(convert_to(coalesce(payload->>'secret',''),'UTF8'));
 teacher := r.secret_hash=digest;
 select * into m from members where room=r.code and secret_hash=digest and active;
 if action='join_shared' then
   if teacher or not exists (
     select from members where room=r.code and active
       and secret_hash=sha256(convert_to(coalesce(payload->>'current_secret',''),'UTF8'))
       and secret_hash<>digest
   ) then raise exception 'DENIED'; end if;
   if not r.allow_handoff and m.id is null then raise exception 'HANDOFF_OFF'; end if;
 end if;
 if action in ('join','join_shared') then
   -- A retry after a lost response rejoins the same membership.
   if length(coalesce(payload->>'secret',''))<>36 then raise exception 'DENIED'; end if;
   if m.id is null then
     if r.named and length(trim(coalesce(payload->>'name',''))) not between 1 and 40 then raise exception 'NAME'; end if;
     if r.named then
       -- In named rooms animal is only a stable position, including for existing rows.
       insert into members(room, secret_hash, name, animal, name_number)
       select r.code, digest, trim(payload->>'name'), coalesce(max(animal), -1) + 1,
         coalesce(max(name_number) filter (where lower(name)=lower(trim(payload->>'name'))),0)+1
       from members where room = r.code returning * into m;
     else
       -- Each group of 32 memberships draws from a fresh set. Departed members keep their label.
       select (count(*)::int / animal_count) * animal_count into animal_base
         from members where room=r.code;
       insert into members(room,secret_hash,name,animal)
       select r.code,digest,'',candidate
         from generate_series(animal_base,animal_base+animal_count-1) as choices(candidate)
         where not exists (select from members where room=r.code and animal=candidate)
         order by random() limit 1 returning * into m;
     end if;
   end if;
   changed := true;
 elsif not teacher and m.id is null then raise exception 'DENIED';
 end if;
 if action in ('read','open','join','join_shared') then
   if action<>'read' then update rooms set touched=now() where code=r.code; end if;
   if changed then perform realtime.send('{}','refresh','kiste:'||r.topic,true); end if;
   return jsonb_build_object('code',r.code,'motto',r.motto,'named',r.named,'round',r.round,'allow_handoff',r.allow_handoff,
     'topic','kiste:'||r.topic,'me',m.id,'teacher',teacher,
     'members',coalesce((select jsonb_agg(jsonb_build_object(
       'id',p.id,'name',p.name,'animal',p.animal,'muted',p.muted,'active',p.active,
       'name_number',p.name_number,'may_rename',p.may_rename) order by p.animal)
       from members p where p.room=r.code and (teacher or p.id=m.id)),'[]'::jsonb),
     'entries',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'member',e.member,'body',e.body,
       'created',e.created,'x',e.x,'y',e.y,'color',e.color,'positioned',e.positioned) order by e.created,e.id)
       from entries e where e.room=r.code and (teacher or e.member=m.id)),'[]'::jsonb))
     || case when teacher then jsonb_build_object('extra',r.extra) else '{}'::jsonb end;
 elsif action='rename' and m.id is not null then
   if not r.named or not m.may_rename then raise exception 'RENAME_LOCKED'; end if;
   new_name := trim(coalesce(payload->>'name',''));
   if length(new_name) not between 1 and 40 or new_name=m.name then raise exception 'NAME'; end if;
   update members set name=new_name, may_rename=false,
     name_number=case when lower(m.name)=lower(new_name) then m.name_number else (
       select coalesce(max(p.name_number),0)+1 from members p
       where p.room=r.code and lower(p.name)=lower(new_name)
     ) end where id=m.id;
 elsif (action='submit' and m.id is not null) or (action='add_card' and teacher) then
   if r.round is distinct from (payload->>'round')::int then raise exception 'ROUND'; end if;
   target := (payload->>'id')::uuid;
   if exists(select from entries where id=target and member=m.id) then return '{}'::jsonb; end if;
   if action='add_card' and exists(select from entries where id=target and room=r.code and member is null) then return '{}'::jsonb; end if;
   if m.muted then raise exception 'MUTED'; end if;
   if length(trim(coalesce(payload->>'body',''))) not between 1 and 400 or length(payload->>'body')>400 then raise exception 'TEXT'; end if;
   requested_color := case when action='add_card' then coalesce(payload->>'color','yellow') else 'yellow' end;
   if requested_color not in ('yellow','mint','pink','lavender','green','red') then raise exception 'COLOR'; end if;
   slot := 0;
   loop
     px := 20+(slot%4)*208; py := 20+(slot/4)*164;
     exit when not exists(select from entries e
       where e.room=r.code and abs(e.x-px)<204 and abs(e.y-py)<160);
     slot := slot+1;
   end loop;
   insert into entries(id,member,room,body,created,x,y,color,positioned)
     values(target,case when action='submit' then m.id end,r.code,payload->>'body',clock_timestamp(),px,py,requested_color,false);
 elsif action='leave' and m.id is not null then
   update members set active=false where id=m.id;
 elsif not teacher then raise exception 'DENIED';
 elsif action='motto' then
   if char_length(trim(coalesce(payload->>'extra',''))) > 80 then raise exception 'EXTRA'; end if;
   update rooms set motto=trim(payload->>'motto'),
     extra=case when payload ? 'extra' then trim(coalesce(payload->>'extra','')) else r.extra end
     where code=r.code;
 elsif action='handoff_setting' then
   update rooms set allow_handoff=(payload->>'allow_handoff')::boolean where code=r.code;
 elsif action='mute' then update members set muted=(payload->>'muted')::boolean where id=(payload->>'id')::uuid and room=r.code;
 elsif action='allow_rename' and r.named then
   update members set may_rename=(payload->>'allowed')::boolean where room=r.code and id=(payload->>'id')::uuid and active;
 elsif action='remove_member' then
   target := (payload->>'id')::uuid;
   update members set active=false, may_rename=false where room=r.code and id=target;
   if coalesce((payload->>'with_entries')::boolean,false) then
     delete from entries where room=r.code and member=target;
   end if;
 elsif action in ('color_entry','edit_card') then
   target := (payload->>'id')::uuid;
   requested_color := coalesce(payload->>'color','');
   if requested_color not in ('yellow','mint','pink','lavender','green','red') then raise exception 'COLOR'; end if;
   if action='edit_card' then
     if length(trim(coalesce(payload->>'body',''))) not between 1 and 400 or length(payload->>'body')>400 then raise exception 'TEXT'; end if;
     update entries set body=payload->>'body',color=requested_color where id=target and room=r.code and member is null;
   else
     update entries set color=requested_color where id=target and room=r.code;
   end if;
 elsif action='clear' then
   if r.round is distinct from (payload->>'round')::int then raise exception 'ROUND'; end if;
   delete from entries where room=r.code and member is not null;
   update rooms set round=round+1 where code=r.code;
 elsif action in ('remove','move') then
   target := (payload->>'id')::uuid;
   if action='move' then
     update entries e set x=greatest(-100000,least(100000,(payload->>'x')::int)),y=greatest(-100000,least(100000,(payload->>'y')::int)),positioned=true
       where e.room=r.code and e.id=target;
   else delete from entries where room=r.code and id=target; end if;
 elsif action='delete' then delete from rooms where code=r.code;
 else raise exception 'DENIED'; end if;
 update rooms set touched=now() where code=r.code;
 perform realtime.send('{}','refresh','kiste:'||r.topic,true);
 return '{}'::jsonb;
end $$;
