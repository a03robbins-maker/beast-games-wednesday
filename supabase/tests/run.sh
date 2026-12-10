#!/bin/bash
# Usage: run.sh <repo>. Rebuilds a test DB and runs the money/permission checks.
# Needs a local Postgres 16 listening on the socket in $P below (initdb + pg_ctl -o "-k /var/tmp/bgw-pg -p 5499").
R=$1; P="psql -h /var/tmp/bgw-pg -p 5499 -U postgres -q -At"
$P -c "drop database if exists t" -c "create database t" >/dev/null
P="$P -d t"; T=$(dirname "$0")
$P -v ON_ERROR_STOP=1 -f $T/stubs.sql >/dev/null 2>&1 || { echo "stubs failed"; exit 1; }
$P -v ON_ERROR_STOP=1 -f $R/supabase/schema.sql >/dev/null 2>&1 || { echo "schema.sql failed"; exit 1; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b; C=00000000-0000-0000-0000-00000000000c
# Two members exist before the migration (backfill test); one joins after.
$P -c "insert into auth.users (id,email) values ('$A','alex@example.com'),('$B','bob@example.com')" >/dev/null
$P -c "update profiles set is_admin=true where id='$A'" >/dev/null
for i in 1 2; do
  out=$($P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/002_season.sql 2>&1 | grep -v NOTICE); rc=$?
  [ -n "$(echo "$out" | grep -i error)" ] && { echo "002 run $i failed: $out"; exit 1; }
done
echo "PASS  migration 002 ran twice"
$P -c "insert into auth.users (id,email) values ('$C','cat@example.com')" >/dev/null
pass=0; fail=0
t(){ # name user sql expect(ok|fail|=value)
  out=$($P -v ON_ERROR_STOP=1 -c "set role authenticated; set request.jwt.claim.sub='$2'; $3" 2>&1); rc=$?
  last=$(echo "$out" | tail -1)
  case "$4" in
    ok)   [ $rc -eq 0 ] && r=PASS || r=FAIL;;
    fail) [ $rc -ne 0 ] && r=PASS || r=FAIL;;
    =*)   [ $rc -eq 0 ] && [ "$last" = "${4#=}" ] && r=PASS || r=FAIL;;
  esac
  [ $r = PASS ] && pass=$((pass+1)) || fail=$((fail+1))
  echo "$r  $1 ${out:+-> $(echo "$last" | cut -c1-80)}"; }
su(){ $P -c "$1" >/dev/null; }
bal(){ t "$1" "$2" "select balance from my_wallet()" "=$3"; }

echo "--- starting fortune"
bal "existing member A got 1000" $A 1000
bal "existing member B got 1000" $B 1000
bal "new member C got 1000" $C 1000
t "re-running backfill does not double pay" $A "select count(*) from ledger where user_id='$A' and kind='start'" "=1"
t "event titles renamed" $A "select string_agg(title, ',' order by starts_at) from events" "=Premiere Night,Week 2,Week 3,Week 4,Grand Finale"

echo "--- ledger is untouchable"
t "member inserts BB into ledger" $B "insert into ledger(user_id,amount,kind,ref) values ('$B',5000,'adjustment','x')" fail
t "admin inserts into ledger directly" $A "insert into ledger(user_id,amount,kind,ref) values ('$A',5000,'adjustment','x')" fail
t "member deletes ledger rows" $B "delete from ledger where user_id='$B'" fail
t "member reads others' ledger" $B "select count(*) from ledger where user_id<>'$B'" "=0"
t "member calls internal balance_of" $B "select balance_of('$A')" fail
t "member calls grant_bailouts" $B "select grant_bailouts()" fail
t "anon calls my_wallet" "" "reset role; set role anon; select * from my_wallet()" fail

echo "--- questions & predictions"
t "member creates question" $B "insert into questions(prompt,options,locks_at) values ('x?','{a,b}',now()+interval '1 day')" fail
su "insert into questions(id,prompt,options,locks_at) values
 ('11111111-1111-1111-1111-111111111111','Who wins the first challenge?','{Red team,Blue team}',now()+interval '1 day'),
 ('22222222-2222-2222-2222-222222222222','Will anyone cry?','{Yes,No}',now()+interval '1 day'),
 ('33333333-3333-3333-3333-333333333333','Episode 1 eliminations over 100?','{Yes,No}',now()+interval '1 day'),
 ('44444444-4444-4444-4444-444444444444','Bonus question','{Yes,No}',now()+interval '1 day'),
 ('55555555-5555-5555-5555-555555555555','Already closed','{Yes,No}',now()-interval '1 minute')"
Q1=11111111-1111-1111-1111-111111111111; Q2=22222222-2222-2222-2222-222222222222; Q3=33333333-3333-3333-3333-333333333333; Q4=44444444-4444-4444-4444-444444444444; Q5=55555555-5555-5555-5555-555555555555
t "member inserts prediction directly" $B "insert into predictions(question_id,user_id,option_index,wager) values ('$Q1','$B',0,250)" fail
t "wager 300 rejected" $B "select place_prediction('$Q1',0,300)" fail
t "wager 0 rejected" $B "select place_prediction('$Q1',0,0)" fail
t "invalid option rejected" $B "select place_prediction('$Q1',2,50)" fail
t "bet after deadline rejected" $B "select place_prediction('$Q5',0,50)" fail
t "B bets 250 on Q1 (750 left)" $B "select place_prediction('$Q1',0,250)" "=750"
t "B bets 250 on Q2 (500 left)" $B "select place_prediction('$Q2',1,250)" "=500"
t "B bets 250 on Q3 (250 left)" $B "select place_prediction('$Q3',0,250)" "=250"
t "B bets 250 on Q4 (0 left)" $B "select place_prediction('$Q4',0,250)" "=0"
t "wallet shows pending" $B "select balance||'/'||pending||'/'||available from my_wallet()" "=1000/1000/0"
t "B edits Q4 to 100 (frees 150)" $B "select place_prediction('$Q4',1,100)" "=150"
t "B can't overspend: Q4 back to 250 ok" $B "select place_prediction('$Q4',1,250)" "=0"
t "B over balance on a new bet" $B "select place_prediction('$Q5',0,50)" fail
t "B sees only own predictions pre-lock" $C "select place_prediction('$Q1',1,100); select count(*) from predictions where user_id<>'$C'" "=0"
t "B withdraws Q4" $B "select withdraw_prediction('$Q4'); select available from my_wallet()" "=250"
t "options locked once bets exist" $A "update questions set options='{Green,Blue}' where id='$Q1'" fail
t "admin can edit wording" $A "update questions set prompt='Who wins challenge 1?' where id='$Q1'" ok
t "admin cannot set answer directly" $A "update questions set status='resolved', correct_option=0 where id='$Q1'" fail
t "admin can't settle before lock" $A "select resolve_question('$Q1',0)" fail
t "member can't settle" $B "select resolve_question('$Q1',0)" fail

echo "--- settlement"
su "update questions set locks_at=now()-interval '1 second' where id in ('$Q1','$Q2','$Q3')"
t "bets locked after deadline" $B "select place_prediction('$Q1',1,50)" fail
t "withdraw locked after deadline" $B "select withdraw_prediction('$Q1')" fail
t "members see everyone after lock" $B "select count(*) from predictions where question_id='$Q1'" "=2"
t "resolve Q1: Red wins" $A "select resolve_question('$Q1',0)->>'won'" "=1"
bal "B won 250 -> 1250" $B 1250
bal "C lost 100 -> 900" $C 900
t "settling Q1 again rejected" $A "select resolve_question('$Q1',1)" fail
bal "B unchanged after double-settle attempt" $B 1250
t "Q1 deadline frozen after settle" $A "update questions set locks_at=now()+interval '1 day' where id='$Q1'" fail
t "void Q2: no money moves" $A "select resolve_question('$Q2',null)->>'void'" "=true"
bal "B still 1250 after void" $B 1250
t "B available after void frees stake" $B "select available from my_wallet()" "=1000"

echo "--- bailout"
su "update questions set locks_at=now()+interval '1 day' where id='$Q4'"
t "C bets 250 Q4" $C "select place_prediction('$Q4',0,250)" ok
t "admin sets C to 250 (-650) with reason" $A "select admin_adjust('$C',-650,'test correction')" ok
t "adjust without reason rejected" $A "select admin_adjust('$C',-1,'')" fail
t "member can't adjust" $B "select admin_adjust('$B',100000,'gift')" fail
bal "C now 250" $C 250
su "update questions set locks_at=now()-interval '1 second' where id='$Q4'"
t "resolve Q4: C loses -> bailout" $A "select resolve_question('$Q4',1)->>'bailouts'" "=1"
bal "C bailed out to 100" $C 100
su "insert into ledger(user_id,amount,kind,ref) values ('$C',-100,'adjustment','zero-again')"
t "second bailout same week pays nobody" "" "reset role; select grant_bailouts()" "=0"
su "delete from ledger where ref='zero-again'"
t "bailout row count" $A "select count(*) from ledger where kind='bailout'" "=1"
t "audit trail records admin" $A "select created_by from ledger where kind='adjustment'" "=$A"

echo "--- champion"
su "insert into contestants(id,number,name) values ('aaaaaaaa-0000-0000-0000-000000000001',1,'Contestant One'),('aaaaaaaa-0000-0000-0000-000000000002',2,'Contestant Two'),('aaaaaaaa-0000-0000-0000-000000000003',3,'Contestant Three')"
K1=aaaaaaaa-0000-0000-0000-000000000001; K2=aaaaaaaa-0000-0000-0000-000000000002; K3=aaaaaaaa-0000-0000-0000-000000000003
su "update season_settings set champion_locks_at=now()+interval '1 day'"
t "member adds contestant" $B "insert into contestants(number,name) values (9,'x')" fail
t "admin marks #3 eliminated" $A "update contestants set eliminated=true, eliminated_at=now() where id='$K3'" ok
t "can't pick eliminated" $B "select pick_champion('$K3')" fail
t "B picks #1" $B "select pick_champion('$K1')" ok
t "B changes to #2" $B "select pick_champion('$K2')" ok
t "C picks #2" $C "select pick_champion('$K2')" ok
t "picks hidden before deadline" $C "select count(*) from champion_picks" "=1"
t "leaderboard hides picks before deadline" $C "select count(champion_id) from leaderboard()" "=0"
t "direct pick insert blocked" $B "insert into champion_picks values ('$B','$K1',now())" fail
t "member can't set the winner" $B "update season_settings set winner_contestant_id='$K2'" fail
t "can't declare before lock" $A "select declare_champion('$K2')" fail
t "can't delete a picked contestant" $A "delete from contestants where id='$K2'" fail
su "update season_settings set champion_locks_at=now()-interval '1 second'"
t "pick after lock rejected" $B "select pick_champion('$K1')" fail
t "picks visible after deadline" $C "select count(*) from champion_picks" "=2"
t "declare #2 champion pays 2" $A "select declare_champion('$K2')" "=2"
t "declaring again rejected" $A "select declare_champion('$K1')" fail
bal "B +1000 -> 2250" $B 2250
bal "C +1000 -> 1100" $C 1100

echo "--- leaderboard, profiles, privacy"
t "leaderboard rows" $B "select count(*) from leaderboard()" "=3"
t "leaderboard top balance" $B "select balance from leaderboard() order by balance desc limit 1" "=2250"
t "leaderboard accuracy for B" $B "select correct||'/'||settled from leaderboard() where user_id='$B'" "=1/1"
t "anon can't call leaderboard" "" "reset role; set role anon; select * from leaderboard()" fail
t "member sets own avatar (storage URL)" $B "update profiles set avatar_url='https://x.supabase.co/storage/v1/object/public/photos/avatars/$B/a.jpg' where id='$B'" ok
t "member sets an outside avatar URL" $B "update profiles set avatar_url='https://evil.example/x.jpg' where id='$B'" fail
t "member approves own photo" $B "update profiles set photo_approved=true where id='$B'" fail
t "member calls set_photo_approved" $B "select set_photo_approved('$B',true)" fail
t "faces hidden until approved" "" "reset role; set role anon; select count(*) from public_faces()" "=0"
t "admin approves B photo" $A "select set_photo_approved('$B',true)" ok
t "anon sees approved face" "" "reset role; set role anon; select count(*) from public_faces()" "=1"
t "changing photo needs re-approval" $B "update profiles set avatar_url='https://x.supabase.co/storage/v1/object/public/photos/avatars/$B/b.jpg' where id='$B'; select photo_approved from profiles where id='$B'" "=f"
t "still can't self-promote to admin" $B "update profiles set is_admin=true where id='$B'" fail
su "insert into event_private(event_id,address) select id,'123 Secret St' from events limit 1"
t "anon can't read address" "" "reset role; set role anon; select count(*) from event_private" "=0"
t "member reads address" $B "select address from event_private" "=123 Secret St"
t "member can't change address" $B "update event_private set address='x'; select address from event_private" "=123 Secret St"
E=$($P -c "select id from events order by starts_at limit 1")
t "member RSVPs with snack" $B "insert into attendance(event_id,user_id,rsvp,bringing,snack) values ('$E','$B','going','yes','Chips')" ok
t "member edits snack" $B "update attendance set snack='Salsa', bringing='yes' where user_id='$B'" ok
t "member can't mark attended" $B "update attendance set attended=true where user_id='$B'" fail
t "snack too long rejected" $B "update attendance set snack=repeat('x',81) where user_id='$B'" fail
t "volunteer to host self" $B "insert into host_volunteers(event_id,user_id) values ('$E','$B')" ok
t "volunteer someone else" $B "insert into host_volunteers(event_id,user_id) values ('$E','$C')" fail
t "member posts announcement" $B "insert into announcements(body) values ('hi')" fail
t "admin posts announcement" $A "insert into announcements(body) values ('Snacks mandatory')" ok
t "member changes deadline" $B "update season_settings set champion_locks_at=now()+interval '9 days'; select (champion_locks_at < now())::text from season_settings" "=true"
t "admin sets trailer" $A "update season_settings set trailer_url='https://www.youtube.com/watch?v=abc'" ok
t "member uploads own avatar file" $B "insert into storage.objects(bucket_id,name) values ('photos','avatars/$B/a.jpg')" ok
t "member uploads into another's folder" $B "insert into storage.objects(bucket_id,name) values ('photos','avatars/$C/a.jpg')" fail
t "member uploads contestant photo" $B "insert into storage.objects(bucket_id,name) values ('photos','contestants/x.jpg')" fail
t "admin uploads contestant photo" $A "insert into storage.objects(bucket_id,name) values ('photos','contestants/x.jpg')" ok

echo "=== $pass passed, $fail failed"
