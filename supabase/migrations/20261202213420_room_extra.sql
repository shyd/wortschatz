alter table wortschatz.rooms add column extra text not null default '' check (char_length(extra) <= 80);

create or replace function public.kiste(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, wortschatz as $$
declare
 r rooms%rowtype; m members%rowtype; teacher boolean; secret text; digest bytea;
 animal_count constant int := 32; -- Number of distinct animals in lib/client.ts.
 animal_base int;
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
       insert into members(room, secret_hash, name, animal)
       select r.code, digest, trim(payload->>'name'), coalesce(max(animal), -1) + 1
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
       'name_number',case when r.named then (
         select count(*) from members prior
         where prior.room=p.room and prior.animal<=p.animal and lower(prior.name)=lower(p.name)
       ) end) order by p.animal)
       from members p where p.room=r.code and (teacher or p.id=m.id)),'[]'::jsonb),
     'entries',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'member',e.member,'body',e.body,'created',e.created,'x',e.x,'y',e.y) order by e.created,e.id)
       from entries e join members p on p.id=e.member where p.room=r.code and (teacher or p.id=m.id)),'[]'::jsonb))
     || case when teacher then jsonb_build_object('extra',r.extra) else '{}'::jsonb end;
 elsif action='submit' and m.id is not null then
   if r.round is distinct from (payload->>'round')::int then raise exception 'ROUND'; end if;
   target := (payload->>'id')::uuid;
   if exists(select from entries where id=target and member=m.id) then return '{}'::jsonb; end if;
   if m.muted then raise exception 'MUTED'; end if;
   if length(trim(coalesce(payload->>'body',''))) not between 1 and 400 or length(payload->>'body')>400 then raise exception 'TEXT'; end if;
   slot := 0;
   loop
     px := 20+(slot%4)*208; py := 20+(slot/4)*164;
     exit when not exists(select from entries e join members p on e.member=p.id
       where p.room=r.code and abs(e.x-px)<204 and abs(e.y-py)<160);
     slot := slot+1;
   end loop;
   insert into entries values(target,m.id,payload->>'body',clock_timestamp(),px,py);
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
 elsif action='clear' then
   if r.round is distinct from (payload->>'round')::int then raise exception 'ROUND'; end if;
   delete from entries e using members p where e.member=p.id and p.room=r.code;
   update rooms set round=round+1 where code=r.code;
 elsif action in ('remove','move') then
   target := (payload->>'id')::uuid;
   if action='move' then
     update entries e set x=greatest(-100000,least(100000,(payload->>'x')::int)),y=greatest(-100000,least(100000,(payload->>'y')::int))
       from members p where e.member=p.id and p.room=r.code and e.id=target;
   else delete from entries e using members p where e.member=p.id and p.room=r.code and e.id=target; end if;
 elsif action='delete' then delete from rooms where code=r.code;
 else raise exception 'DENIED'; end if;
 update rooms set touched=now() where code=r.code;
 perform realtime.send('{}','refresh','kiste:'||r.topic,true);
 return '{}'::jsonb;
end $$;
