#!/bin/bash
# Usage: supabase/tests/run004.sh <repo>
# Runs every 003 economy test with migration 004 applied on top (so 004
# changes nothing for real rounds), then tests practice rounds and
# removing / deleting members.
# Needs the same local Postgres 16 as run.sh.
R=$1; P="psql -h /var/tmp/bgw-pg -p 5499 -U postgres -q -At"
$P -c "drop database if exists e" -c "create database e" >/dev/null
P="$P -d e"; T=$(dirname "$0")
$P -v ON_ERROR_STOP=1 -f $T/stubs.sql >/dev/null 2>&1 || { echo "stubs failed"; exit 1; }
$P -v ON_ERROR_STOP=1 -f $R/supabase/schema.sql >/dev/null 2>&1 || { echo "schema failed"; exit 1; }
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; D=00000000-0000-0000-0000-00000000000d; E=00000000-0000-0000-0000-00000000000e
$P -c "insert into auth.users (id,email) values ('$A','alex@x.com'),('$B','bob@x.com'),('$C','cat@x.com'),('$D','dan@x.com')" >/dev/null
$P -c "update profiles set is_admin=true, display_name='Alex' where id='$A'; update profiles set display_name='Bob' where id='$B';
       update profiles set display_name='Cat' where id='$C'; update profiles set display_name='Dan' where id='$D'" >/dev/null
$P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/002_season.sql >/dev/null 2>&1 || { echo "002 failed"; exit 1; }
# A pre-existing champion pick must carry over as a jackpot ticket.
$P -c "insert into contestants(id,number,name) values ('c0000000-0000-0000-0000-000000000009',9,'Legacy Pick');
       insert into champion_picks(user_id,contestant_id) values ('$A','c0000000-0000-0000-0000-000000000009')" >/dev/null
for i in 1 2; do
  out=$($P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/003_economy.sql 2>&1 | grep -v NOTICE)
  [ -n "$(echo "$out" | grep -i error)" ] && { echo "003 run $i failed: $out"; exit 1; }
done
for i in 1 2; do
  out=$($P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/004_practice_members.sql 2>&1 | grep -v NOTICE)
  [ -n "$(echo "$out" | grep -i error)" ] && { echo "004 run $i failed: $out"; exit 1; }
  out=$($P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/005_spoilers_reminders.sql 2>&1 | grep -v NOTICE)
  [ -n "$(echo "$out" | grep -i error)" ] && { echo "005 run $i failed: $out"; exit 1; }
  out=$($P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/006_practice_like_real.sql 2>&1 | grep -v NOTICE)
  [ -n "$(echo "$out" | grep -i error)" ] && { echo "006 run $i failed: $out"; exit 1; }
  out=$($P -v ON_ERROR_STOP=1 -f $R/supabase/migrations/007_bonuses.sql 2>&1 | grep -v NOTICE)
  [ -n "$(echo "$out" | grep -i error)" ] && { echo "007 run $i failed: $out"; exit 1; }
done
echo "PASS  migrations 002 + 003 + 004 + 005 + 006 + 007 ran (each twice)"
pass=0; fail=0
t(){ out=$($P -v ON_ERROR_STOP=1 -c "set role authenticated; set request.jwt.claim.sub='$2'; $3" 2>&1); rc=$?
  last=$(echo "$out" | tail -1)
  case "$4" in ok) [ $rc -eq 0 ] && r=PASS || r=FAIL;; fail) [ $rc -ne 0 ] && r=PASS || r=FAIL;;
    =*) [ $rc -eq 0 ] && [ "$last" = "${4#=}" ] && r=PASS || r=FAIL;; esac
  [ $r = PASS ] && pass=$((pass+1)) || fail=$((fail+1))
  echo "$r  $1 ${out:+-> $(echo "$last" | cut -c1-90)}"; }
su(){ $P -c "$1" >/dev/null; }
bal(){ t "$1" "$2" "select balance from my_wallet()" "=$3"; }
c(){ echo "c0000000-0000-0000-0000-00000000000$1"; }
su "insert into contestants(id,number,name) values ('$(c 1)',1,'Ann'),('$(c 2)',2,'Ben'),('$(c 3)',3,'Cy'),('$(c 4)',4,'Di'),('$(c 5)',5,'Ed'),('$(c 6)',6,'Fay'),('$(c 7)',7,'Gus')"

echo "--- carry-over + mega jackpot"
# The seeded tier deadlines are real dates; tests run against a moving clock,
# so the legacy ticket gets whichever tier was open when 003 ran.
t "legacy pick became a ticket at the open tier" $A "select jackpot = (select amount from jackpot_tiers where tier = t.tier) from jackpot_tickets t where user_id='$A'" "=t"
su "update jackpot_tiers set closes_at = now() + make_interval(days => tier * 7)"
t "current tier is The Blind Bet" $B "select title from current_jackpot_tier()" "=The Blind Bet"
t "B locks Fay for 100,000" $B "select lock_jackpot_ticket('$(c 6)')" "=100000"
t "B cannot change ticket" $B "select lock_jackpot_ticket('$(c 1)')" fail
t "B cannot delete ticket" $B "delete from jackpot_tickets where user_id='$B'" fail
t "C also picks Fay" $C "select lock_jackpot_ticket('$(c 6)')" "=100000"
t "member cannot read others' tickets" $B "select count(*) from jackpot_tickets" "=1"
t "board hides others' picks while open" $B "select count(contestant) from jackpot_board()" "=1"
t "board shows everyone's status" $B "select count(*) from jackpot_board()" "=3"
su "update jackpot_tiers set closes_at = now() - interval '1 day' where tier = 1"
t "after tier 1, D gets The Early Investor" $D "select lock_jackpot_ticket('$(c 2)')" "=40000"
t "member cannot edit tiers" $B "update jackpot_tiers set amount=1 where tier=2; select amount from jackpot_tiers where tier=2" "=40000"
t "old pick_champion retired" $B "select pick_champion('$(c 1)')" fail

echo "--- rounds: admin control"
t "member cannot create round" $B "insert into betting_rounds(name,episodes) values ('x','{1}')" fail
R1=r0000000-0000-0000-0000-000000000001; R1=$(echo $R1 | sed 's/r/a/')
t "admin creates round for episodes 1-3" $A "insert into betting_rounds(id,name,episodes) values ('$R1','Premiere','{1,2,3}') returning wager_max" "=500"
t "unscheduled round rejects bets" $B "select place_survival_bet('$R1','$(c 3)',100)" fail
t "admin opens betting now" $A "update betting_rounds set opens_at=now()-interval '1 second' where id='$R1'" ok
t "B allowance is 500" $B "select allowance from my_round('$R1')" "=500"
t "wager 75 rejected (steps of 50)" $B "select place_survival_bet('$R1','$(c 3)',75)" fail
t "wager 600 rejected (max 500)" $B "select place_survival_bet('$R1','$(c 3)',600)" fail
t "bet 300 on Cy" $B "select place_survival_bet('$R1','$(c 3)',300)" ok
t "bet 200 on Di" $B "select place_survival_bet('$R1','$(c 4)',200)" ok
t "third bet blocked by 500 allowance" $B "select place_survival_bet('$R1','$(c 5)',50)" fail
t "changing Cy to 250 frees 50" $B "select place_survival_bet('$R1','$(c 3)',250)" ok
t "now a third bet of 50 fits" $B "select place_survival_bet('$R1','$(c 5)',50)" ok
t "only one bet per contestant" $B "select count(*) from survival_bets where user_id='$B' and contestant_id='$(c 3)'" "=1"
t "C: three bets" $C "select place_survival_bet('$R1','$(c 1)',50), place_survival_bet('$R1','$(c 2)',50), place_survival_bet('$R1','$(c 4)',50)" ok
t "C: fourth bet blocked (max three)" $C "select place_survival_bet('$R1','$(c 5)',50)" fail
t "member cannot insert bets directly" $B "insert into survival_bets(round_id,user_id,contestant_id,wager) values ('$R1','$B','$(c 7)',50)" fail
t "B available = 1000 - 500 on the line" $B "select available from my_wallet()" "=500"
t "others' bets hidden while open" $C "select count(*) from survival_bets where user_id='$B'" "=0"
t "admin pauses betting" $A "update betting_rounds set paused=true where id='$R1'" ok
t "paused round rejects bets" $C "select cancel_survival_bet('$R1','$(c 1)')" fail
su "update betting_rounds set paused=false where id='$R1'"
t "episode change blocked once bets exist" $A "update betting_rounds set episodes='{1,2}' where id='$R1'" fail
t "admin closes betting now" $A "update betting_rounds set closes_at=now() where id='$R1'" ok
t "closed round rejects bets" $D "select place_survival_bet('$R1','$(c 1)',50)" fail
t "bets visible to all after close" $C "select count(*) from survival_bets where user_id='$B'" "=3"
t "member cannot change round limits" $A "update betting_rounds set allowance_cap=99999 where id='$R1'" fail

echo "--- spoiler protection"
t "member cannot read staged results" $B "select count(*) from contestant_results" "=0"
t "member cannot stage results" $B "insert into contestant_results(contestant_id,eliminated_episode) values ('$(c 3)',2)" fail
t "admin stages: Cy out ep 2, Ann out ep 5" $A "insert into contestant_results(contestant_id,eliminated_episode) values ('$(c 3)',2),('$(c 1)',5)" ok
t "unapproved: Cy still active publicly" $B "select status from contestants where id='$(c 3)'" "=active"
t "unapproved: balances unchanged" $B "select balance from my_wallet()" "=1000"
t "member cannot preview results" $B "select preview_results(3)" fail
t "member cannot approve results" $B "select approve_results(3)" fail
t "preview shows 1 elimination" $A "select jsonb_array_length(preview_results(3)->'eliminated')" "=1"
t "preview: B loses on Cy" $A "select outcome from jsonb_to_recordset(preview_results(3)->'bets') as x(player text, contestant text, outcome text) where player='Bob' and contestant='Cy'" "=lost"

echo "--- approve & publish"
t "approve through episode 3" $A "select (approve_results(3)->>'bets_settled')" "=6"
t "Cy now eliminated publicly" $B "select status from contestants where id='$(c 3)'" "=eliminated"
t "Ann (ep 5) still active" $B "select status from contestants where id='$(c 1)'" "=active"
bal "B: -250 +200 +50 = 1000" $B 1000
bal "C: three winners +150" $C 1150
t "approving again pays nothing twice" $A "select (approve_results(3)->>'bets_settled')" "=0"
bal "B unchanged after re-approval" $B 1000
t "round is settled" $B "select status from betting_rounds where id='$R1'" "=settled"
t "snapshots recorded" $B "select count(*) from balance_snapshots where batch=1" "=4"

echo "--- federal reserve + allowance"
su "set role authenticated; set request.jwt.claim.sub='$A'; select admin_adjust('$D', -975, 'test: crash')"
t "D settles at 25 (rating F after approval)" $A "select (approve_results(3)->>'batch')" "=3"
t "D rated F" $D "select rating from balance_snapshots where user_id='$D' order by batch desc limit 1" "=F"
t "downgrade logged in activity" $D "select count(*) from activity where kind='downgrade' and user_id='$D'" "=1"
R2=a0000000-0000-0000-0000-000000000002
t "combined round: episodes 4-7 (Dec 23 skipped)" $A "insert into betting_rounds(id,name,episodes,opens_at) values ('$R2','Weeks 2+3','{4,5,6,7}',now()-interval '1 second')" ok
t "D's allowance after bailout is 50" $D "select allowance from my_round('$R2')" "=50"
bal "D topped up to exactly 100" $D 100
t "bailout recorded once" $D "select count(*) from ledger where user_id='$D' and kind='bailout'" "=1"
t "reopen round (close + open)" $A "update betting_rounds set closes_at=now() where id='$R2'; update betting_rounds set closes_at=null where id='$R2'" ok
t "reopening: no second bailout" $D "select bailout||'/'||allowance from my_round('$R2')" "=75/50"
bal "D still 100" $D 100
t "C allowance = floor(1150*50%/50)*50 = 550" $C "select allowance from my_round('$R2')" "=550"
t "B allowance 500" $B "select allowance from my_round('$R2')" "=500"
su "insert into auth.users (id,email) values ('$E','eve@x.com')"
t "late joiner gets 1000 + 500 allowance" $E "select allowance from my_round('$R2')" "=500"
t "late joiner can still win 40,000" $E "select lock_jackpot_ticket('$(c 7)')" "=40000"

echo "--- prop bets share the allowance"
Q=b0000000-0000-0000-0000-000000000001
su "insert into questions(id,prompt,options,locks_at,round_id) values ('$Q','Teams challenge?','{Yes,No}',now()+interval '1 day','$R2')"
t "B prop bet 400" $B "select place_prediction('$Q',0,400)" ok
t "B survival 150 exceeds remaining 100" $B "select place_survival_bet('$R2','$(c 2)',150)" fail
t "B survival 100 fits" $B "select place_survival_bet('$R2','$(c 2)',100)" ok
t "bet on eliminated Cy rejected" $C "select place_survival_bet('$R2','$(c 3)',50)" fail
t "D cannot overspend 100 BB balance" $D "select place_survival_bet('$R2','$(c 2)',100)" fail
t "D bets 50" $D "select place_survival_bet('$R2','$(c 2)',50)" ok

echo "--- void and refund"
t "void round R2" $A "select void_round('$R2')->>'survival_refunded'" "=2"
t "B stake released" $B "select available from my_wallet()" "=1000"
t "B prop refunded" $B "select outcome from predictions where question_id='$Q' and user_id='$B'" "=void"
t "voided round rejects bets" $B "select place_survival_bet('$R2','$(c 4)',50)" fail

echo "--- BeastPay"
R3=a0000000-0000-0000-0000-000000000003
su "insert into betting_rounds(id,name,episodes,opens_at) values ('$R3','Week 4','{8}',now())"
t "B pays C 2 BB" $B "select send_bb('$C',2,'Thoughts and prayers.')" "=0"
t "B cannot send more this round" $B "select send_bb('$C',1,'more')" fail
t "C cannot send 3 BB" $C "select send_bb('$B',3,null)" fail
t "C sends 1 then 1" $C "select send_bb('$B',1,null), send_bb('$D',1,'For your retirement.')" ok
t "C third transfer blocked" $C "select send_bb('$D',1,null)" fail
t "cannot pay yourself" $D "select send_bb('$D',1,null)" fail
t "transfer in activity feed" $B "select body from activity where kind='transfer' order by id limit 1" '=Bob paid Cat 2 BB — "Thoughts and prayers."'
t "member cannot insert transfers" $B "insert into transfers(from_user,to_user,amount,round_key) values ('$C','$B',100,'x')" fail
su "update betting_rounds set opens_at=now()+interval '1 hour' where id='$R3'"
R4=a0000000-0000-0000-0000-000000000004
su "insert into betting_rounds(id,name,episodes,opens_at) values ('$R4','Week 5','{9}',now())"
t "new round: B can send again" $B "select send_bb('$C',1,null)" "=1"

echo "--- mega jackpot payout"
su "insert into contestant_results(contestant_id,is_winner) values ('$(c 6)',true) on conflict (contestant_id) do update set is_winner=true"
t "crown requires approval call by admin" $B "select crown_champion('$(c 6)')" fail
t "approve finale and crown" $A "select (approve_results(10, true)->>'eliminated')" "=1"
t "B paid 100,000 jackpot" $B "select amount from ledger where user_id='$B' and kind='jackpot'" "=100000"
t "C paid 100,000 too" $C "select amount from ledger where user_id='$C' and kind='jackpot'" "=100000"
t "D's eliminated pick paid nothing" $D "select count(*) from ledger where user_id='$D' and kind='jackpot'" "=0"
t "crowning again pays nothing" $A "select crown_champion('$(c 6)')" "=0"
t "different champion refused" $A "select crown_champion('$(c 2)')" fail
t "Fay is the winner" $B "select status from contestants where id='$(c 6)'" "=winner"
t "upgrade to AAA logged" $B "select count(*) from activity where kind='upgrade' and user_id='$B'" "=1"

echo "--- prop settled on the approve screen (close round, resolve, approve)"
R6=a0000000-0000-0000-0000-000000000006; Q6=b0000000-0000-0000-0000-000000000006
su "insert into betting_rounds(id,name,episodes,opens_at) values ('$R6','Prop round','{20}',now()-interval '1 hour')"
su "insert into questions(id,prompt,options,locks_at,round_id) values ('$Q6','Anyone cry?','{Yes,No}','2099-01-01','$R6')"
t "D bets 50 on Yes" $D "select place_prediction('$Q6',0,50) is not null" "=t"
t "cannot settle while betting is open" $A "select resolve_question('$Q6',0) is not null" fail
t "admin closes the round" $A "update betting_rounds set closes_at=now() where id='$R6'" ok
t "admin settles the prop" $A "select (resolve_question('$Q6',0)->>'won')::int" "=1"
t "prop paid once" $A "select count(*) from ledger where kind='prediction' and ref='$Q6'" "=1"
t "approve settles the round" $A "select approve_results(20) ? 'batch'" "=t"
t "snapshot includes the prop win" $A "select (select balance from balance_snapshots where user_id='$D' order by batch desc limit 1) = (select sum(amount) from ledger where user_id='$D')" "=t"
t "round settled" $A "select status from betting_rounds where id='$R6'" "=settled"
echo "--- members can't reach internals"
for f in "take_snapshot()" "ensure_round_entries('$R1')" "balance_of('$B')" "void_round('$R1')" "void_survival_bet('$R1')"; do
  t "member calls $f" $B "select $f" fail; done
t "member cannot write activity" $B "insert into activity(kind,body) values ('x','fake news')" fail
t "member cannot publish journal" $B "insert into journal_editions(headline,body,status) values ('x','y','published')" fail
t "anon cannot read ledger rows" "" "reset role; set role anon; select * from economy_ledger()" fail
echo "--- 004: practice rounds are play money"
R7=a0000000-0000-0000-0000-000000000007; Q7=b0000000-0000-0000-0000-000000000007
R8=a0000000-0000-0000-0000-000000000008; Q8=b0000000-0000-0000-0000-000000000008
sq(){ $P -c "$1"; }
t "admin creates a practice round" $A "insert into betting_rounds(id,name,episodes,practice,opens_at) values ('$R7','Practice','{0}',true,now()-interval '1 hour') returning survival_enabled" "=t"
su "insert into questions(id,prompt,options,locks_at,round_id) values ('$Q7','Pizza before 7?','{Yes,No}','2099-01-01','$R7')"
BB=$(sq "select balance_of('$B')"); CB=$(sq "select balance_of('$C')")
t "B bets 500 on Yes" $B "select place_prediction('$Q7',0,500) is not null" "=t"
t "C bets 500 on No" $C "select place_prediction('$Q7',1,500) is not null" "=t"
t "practice bet doesn't tie up real money" $B "select pending from my_wallet()" "=0"
t "practice flag can't be changed" $A "update betting_rounds set practice=false where id='$R7'" fail
t "no bailouts for a practice round" $A "select count(*) from ledger where ref='round:$R7'" "=0"
t "admin closes practice round" $A "update betting_rounds set closes_at=now() where id='$R7'" ok
t "admin settles practice prop" $A "select (resolve_question('$Q7',0)->>'won')::int" "=1"
t "B's practice bet shows as won" $B "select outcome from predictions where question_id='$Q7' and user_id='$B'" "=won"
t "no ledger rows for practice" $A "select count(*) from ledger where ref='$Q7'" "=0"
t "B balance unchanged" $B "select balance from my_wallet()" "=$BB"
t "C balance unchanged" $C "select balance from my_wallet()" "=$CB"
t "member can't finish a practice round" $B "select settle_practice_round('$R7')" fail
t "admin finishes practice round" $A "select settle_practice_round('$R7')->>'refunded'" "=0"
t "practice round settled" $A "select status from betting_rounds where id='$R7'" "=settled"
t "real round isn't a practice round" $A "select settle_practice_round('$R6')" fail
su "insert into betting_rounds(id,name,episodes,practice,opens_at) values ('$R8','Practice 2','{1}',true,now()-interval '1 hour')"
su "insert into questions(id,prompt,options,locks_at,round_id) values ('$Q8','Jimmy wears blue?','{Yes,No}','2099-01-01','$R8')"
t "B bets on practice 2" $B "select place_prediction('$Q8',0,50) is not null" "=t"
t "approve results ignores practice rounds" $A "select approve_results(40) ? 'batch'" "=t"
t "practice 2 still open" $A "select status from betting_rounds where id='$R8'" "=open"
t "finishing refunds the unsettled prop" $A "select settle_practice_round('$R8')->>'refunded'" "=1"
t "practice prop voided" $B "select outcome from predictions where question_id='$Q8' and user_id='$B'" "=void"

echo "--- 004: remove / restore / delete members"
F=00000000-0000-0000-0000-00000000000f
su "insert into auth.users (id,email) values ('$F','eve@x.com'); update profiles set display_name='Eve' where id='$F'"
t "B sees Eve" $B "select count(*) from profiles where id='$F'" "=1"
t "member can't remove people" $B "select set_member_removed('$F',true)" fail
t "admin can't remove self" $A "select set_member_removed('$A',true)" fail
t "admin removes Eve (sign-in blocked too)" $A "select set_member_removed('$F',true)" "=t"
t "Eve is banned in auth" "" "reset role; select (select banned_until from auth.users where id='$F') > now() + interval '50 years'" "=t"
t "B no longer sees Eve" $B "select count(*) from profiles where id='$F'" "=0"
t "Eve still sees herself" $F "select count(*) from profiles where id='$F'" "=1"
t "admin still sees Eve" $A "select count(*) from profiles where id='$F'" "=1"
t "Eve off the leaderboard" $B "select count(*) from leaderboard() where user_id='$F'" "=0"
out=$($P -c "insert into predictions(question_id,user_id,option_index,wager) values ('$Q7','$F',0,50)" 2>&1)
echo "$out" | grep -q "removed by the Commissioner" && { pass=$((pass+1)); echo "PASS  removed member can't bet"; } || { fail=$((fail+1)); echo "FAIL  removed member can't bet -> $out"; }
out=$($P -c "insert into transfers(from_user,to_user,amount,round_key) values ('$B','$F',5,'x')" 2>&1)
echo "$out" | grep -q "removed by the Commissioner" && { pass=$((pass+1)); echo "PASS  nobody can pay a removed member"; } || { fail=$((fail+1)); echo "FAIL  nobody can pay a removed member -> $out"; }
t "admin restores Eve" $A "select set_member_removed('$F',false)" "=t"
t "ban lifted" "" "reset role; select banned_until is null from auth.users where id='$F'" "=t"
t "B sees Eve again" $B "select count(*) from profiles where id='$F'" "=1"
su "update profiles set is_admin=true where id='$C'"
t "can't remove an admin" $A "select set_member_removed('$C',true)" fail
t "can't delete an admin" $A "select delete_member_forever('$C')" fail
su "update profiles set is_admin=false where id='$C'"
t "member can't delete people" $B "select delete_member_forever('$F')" fail
t "admin can't delete self" $A "select delete_member_forever('$A')" fail
t "admin deletes Eve forever" $A "select delete_member_forever('$F')" ok
t "Eve's login is gone" "" "reset role; select count(*) from auth.users where id='$F'" "=0"
t "Eve's profile and ledger are gone" $A "select (select count(*) from profiles where id='$F') + (select count(*) from ledger where user_id='$F')" "=0"
echo "--- 005: spoiler reveals + reminders"
t "B marks Round 1 watched" $B "insert into spoiler_reveals(round_id) values ('$R1')" ok
t "B sees own reveal" $B "select count(*) from spoiler_reveals where user_id='$B'" "=1"
t "C can't see B's reveal" $C "select count(*) from spoiler_reveals where user_id='$B'" "=0"
t "C can't mark for B" $C "insert into spoiler_reveals(user_id,round_id) values ('$B','$R6')" fail
t "B can't delete a reveal" $B "delete from spoiler_reveals where user_id='$B'" fail
t "admin records a reminder" $A "update betting_rounds set reminded_at=now() where id='$R6'" ok
t "member can't record a reminder" $B "update betting_rounds set reminded_at=now() where id='$R6' returning 1" "="
echo "--- 006: practice rounds work like real rounds"
R9=a0000000-0000-0000-0000-000000000009; Q9=b0000000-0000-0000-0000-000000000009
su "insert into contestants(id,number,name) values ('c0000000-0000-0000-0000-000000000011',11,'Kai'),('c0000000-0000-0000-0000-000000000012',12,'Lu'),('c0000000-0000-0000-0000-000000000013',13,'Mo')"
K=c0000000-0000-0000-0000-000000000011; L=c0000000-0000-0000-0000-000000000012; M=c0000000-0000-0000-0000-000000000013
t "admin creates practice round with survival" $A "insert into betting_rounds(id,name,episodes,practice,opens_at) values ('$R9','Practice 3','{0}',true,now()-interval '1 hour') returning survival_enabled" "=t"
su "insert into questions(id,prompt,options,locks_at,round_id) values ('$Q9','Snacks run out?','{Yes,No}','2099-01-01','$R9')"
BB=$(sq "select balance_of('$B')"); CB=$(sq "select balance_of('$C')")
t "B survival bet on Kai" $B "select place_survival_bet('$R9','$K',200)" ok
t "B survival bet on Lu" $B "select place_survival_bet('$R9','$L',100)" ok
t "C survival bet on Mo" $C "select place_survival_bet('$R9','$M',300)" ok
t "C prop bet" $C "select place_prediction('$Q9',0,100) is not null" "=t"
t "practice survival bets don't tie up money" $B "select pending from my_wallet()" "=0"
t "admin closes, answers prop" $A "update betting_rounds set closes_at=now() where id='$R9'; select (resolve_question('$Q9',0)->>'won')::int" "=1"
t "member can't finish practice" $B "select finish_practice_round('$R9','{$L}')" fail
t "admin finishes: Lu is out" $A "select finish_practice_round('$R9','{$L}')->>'survival_settled'" "=3"
t "Kai bet won" $B "select outcome from survival_bets where round_id='$R9' and contestant_id='$K'" "=won"
t "Lu bet lost" $B "select outcome from survival_bets where round_id='$R9' and contestant_id='$L'" "=lost"
t "Lu still active for real" $B "select status from contestants where id='$L'" "=active"
t "no ledger rows from practice survival" $A "select count(*) from ledger l join survival_bets b on b.id::text=l.ref where b.round_id='$R9'" "=0"
t "B balance unchanged" $B "select balance from my_wallet()" "=$BB"
t "C balance unchanged" $C "select balance from my_wallet()" "=$CB"
t "practice out list stored" $B "select practice_out = '{$L}' from betting_rounds where id='$R9'" "=t"
t "standings: C +400 first" $B "select name || ' ' || net from practice_standings('$R9') limit 1" "=Cat 400"
t "standings: B +100" $B "select net from practice_standings('$R9') where name='Bob'" "=100"
t "no standings for real rounds" $B "select count(*) from practice_standings('$R1')" "=0"
echo "--- 007: attendance + snack bonuses"
EV=e0000000-0000-0000-0000-000000000001
su "insert into events(id,title,starts_at) values ('$EV','Premiere Night',now())"
DB=$(sq "select balance_of('$D')")
t "member can't mark attendance" $B "select set_attended('$EV','$D',true)" fail
t "member can't mark snacks" $B "select set_brought_snacks('$EV','$D',true)" fail
t "member can't call sync_bonus" $B "select sync_bonus('$EV','$D','attendance',true)" fail
t "member can't set own snack flag" $D "update attendance set brought_snacks=true where user_id='$D'" fail
t "admin marks D attended" $A "select set_attended('$EV','$D',true)" ok
t "D +100" $D "select balance from my_wallet()" "=$((DB+100))"
t "marking again pays nothing" $A "select set_attended('$EV','$D',true)" ok
t "still +100" $D "select balance from my_wallet()" "=$((DB+100))"
t "admin marks D brought snacks" $A "select set_brought_snacks('$EV','$D',true)" ok
t "D +150" $D "select balance from my_wallet()" "=$((DB+150))"
t "attendance in feed" $D "select count(*) from activity where kind='attendance' and user_id='$D'" "=1"
t "untick attendance takes it back" $A "select set_attended('$EV','$D',false)" ok
t "D +50" $D "select balance from my_wallet()" "=$((DB+50))"
t "re-tick pays again once" $A "select set_attended('$EV','$D',true)" ok
t "D +150 again" $D "select balance from my_wallet()" "=$((DB+150))"
t "admin changes bonus to 200" $A "update season_settings set attendance_bonus=200 where id=1" ok
t "member can't change bonus" $B "update season_settings set attendance_bonus=5000 where id=1 returning 1" "="
t "existing night keeps its amount" $A "select set_attended('$EV','$D',true)" ok
t "D still +150" $D "select balance from my_wallet()" "=$((DB+150))"
t "D sees bonus rows" $D "select count(*) from ledger where user_id='$D' and kind in ('attendance','snacks')" "=4"
echo "=== $pass passed, $fail failed"
