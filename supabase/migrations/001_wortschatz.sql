create schema if not exists wortschatz;
revoke all on schema wortschatz from public, anon, authenticated;

create table wortschatz.rooms (
 code text primary key, motto text not null check(length(motto) between 1 and 160),
 named boolean not null, secret_hash bytea not null, topic uuid not null default gen_random_uuid(),
 round int not null default 1, touched timestamptz not null default now()
);
create table wortschatz.members (
 id uuid primary key default gen_random_uuid(), room text not null references wortschatz.rooms on delete cascade,
 secret_hash bytea not null, name text not null, animal int not null, muted boolean not null default false,
 active boolean not null default true, unique(room,animal), unique(room,secret_hash)
);
create table wortschatz.entries (
 id uuid primary key, member uuid not null references wortschatz.members on delete cascade,
 body text not null check(length(trim(body)) between 1 and 400), created timestamptz not null default now(),
 x int not null, y int not null
);
create index on wortschatz.entries(member);
create index on wortschatz.rooms(touched);

-- The public function is the only client interface to these private tables.
create function public.kiste(action text, payload jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, wortschatz as $$
declare
 r rooms%rowtype; m members%rowtype; teacher boolean; secret text; digest bytea;
 target uuid; slot int; px int; py int; changed boolean := false;
begin
 if action='create' then
   secret := gen_random_uuid()::text;
   loop
     insert into rooms(code,motto,named,secret_hash)
     values(upper(left(replace(gen_random_uuid()::text,'-',''),8)),trim(payload->>'motto'),
       (payload->>'named')::boolean,sha256(convert_to(secret,'UTF8')))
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
 if action='join' then
   -- A retry after a lost response rejoins the same membership.
   if length(coalesce(payload->>'secret',''))<>36 then raise exception 'DENIED'; end if;
   if m.id is null then
     if r.named and length(trim(coalesce(payload->>'name',''))) not between 1 and 40 then raise exception 'NAME'; end if;
     insert into members(room,secret_hash,name,animal)
     select r.code,digest,case when r.named then trim(payload->>'name') else '' end,coalesce(max(animal),-1)+1
     from members where room=r.code returning * into m;
   end if;
   changed := true;
 elsif not teacher and m.id is null then raise exception 'DENIED';
 end if;
 if action in ('read','open','join') then
   if action<>'read' then update rooms set touched=now() where code=r.code; end if;
   if changed then perform realtime.send('{}','refresh','kiste:'||r.topic,true); end if;
   return jsonb_build_object('code',r.code,'motto',r.motto,'named',r.named,'round',r.round,
     'topic','kiste:'||r.topic,'me',m.id,'teacher',teacher,
     'members',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'animal',animal,'muted',muted,'active',active) order by animal)
       from members where room=r.code and (teacher or id=m.id)),'[]'::jsonb),
     'entries',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'member',e.member,'body',e.body,'created',e.created,'x',e.x,'y',e.y) order by e.created,e.id)
       from entries e join members p on p.id=e.member where p.room=r.code and (teacher or p.id=m.id)),'[]'::jsonb));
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
 elsif action='motto' then update rooms set motto=trim(payload->>'motto') where code=r.code;
 elsif action='mute' then update members set muted=(payload->>'muted')::boolean where id=(payload->>'id')::uuid and room=r.code;
 elsif action='clear' then
   if r.round is distinct from (payload->>'round')::int then raise exception 'ROUND'; end if;
   delete from entries e using members p where e.member=p.id and p.room=r.code;
   update rooms set round=round+1 where code=r.code;
 elsif action in ('remove','move') then
   target := (payload->>'id')::uuid;
   if action='move' then
     update entries e set x=greatest(0,least(100000,(payload->>'x')::int)),y=greatest(0,least(100000,(payload->>'y')::int))
       from members p where e.member=p.id and p.room=r.code and e.id=target;
   else delete from entries e using members p where e.member=p.id and p.room=r.code and e.id=target; end if;
 elsif action='delete' then delete from rooms where code=r.code;
 else raise exception 'DENIED'; end if;
 update rooms set touched=now() where code=r.code;
 perform realtime.send('{}','refresh','kiste:'||r.topic,true);
 return '{}'::jsonb;
end $$;
revoke all on function public.kiste(text,jsonb) from public;
grant execute on function public.kiste(text,jsonb) to anon, authenticated;

-- Random channel capabilities carry invalidations only. Clients have no send policy.
create policy wortschatz_receive on realtime.messages for select to anon, authenticated
 using (extension='broadcast' and realtime.topic() like 'kiste:%');
