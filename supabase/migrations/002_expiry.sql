create extension if not exists pg_cron;
select cron.schedule('wortschatz-expiry','17 * * * *',$job$
 with expired as (delete from wortschatz.rooms where touched <= now()-interval '90 days' returning topic)
 select realtime.send('{}','refresh','kiste:'||topic,true) from expired;
$job$);
