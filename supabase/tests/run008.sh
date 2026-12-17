#!/bin/bash
# Usage: supabase/tests/run008.sh <repo>
# Builds on run004.sh (all earlier migrations and tests), then applies 008+
# twice each and tests the new rules.
R=$1; T=$(dirname "$0")
bash $T/run004.sh $R | tail -1
P="psql -h /var/tmp/bgw-pg -p 5499 -U postgres -q -At -d e"
for f in $R/supabase/migrations/0{08,09,10,11,12,13}_*.sql; do
  [ -f "$f" ] || continue
  for i in 1 2; do
    out=$($P -v ON_ERROR_STOP=1 -f $f 2>&1 | grep -v NOTICE)
    [ -n "$(echo "$out" | grep -i error)" ] && { echo "$(basename $f) run $i failed: $out"; exit 1; }
  done
  echo "PASS  $(basename $f) ran twice"
done
# Earlier tests enter results for many episodes; 012's tests narrow this below.
$P -c "update season_settings set watched_through = 99 where id = 1" >/dev/null
A=00000000-0000-0000-0000-00000000000a; B=00000000-0000-0000-0000-00000000000b
C=00000000-0000-0000-0000-00000000000c; D=00000000-0000-0000-0000-00000000000d
pass=0; fail=0
t(){ out=$($P -v ON_ERROR_STOP=1 -c "set role authenticated; set request.jwt.claim.sub='$2'; $3" 2>&1); rc=$?
  last=$(echo "$out" | tail -1)
  case "$4" in ok) [ $rc -eq 0 ] && r=PASS || r=FAIL;; fail) [ $rc -ne 0 ] && r=PASS || r=FAIL;;
    =*) [ $rc -eq 0 ] && [ "$last" = "${4#=}" ] && r=PASS || r=FAIL;; esac
  [ $r = PASS ] && pass=$((pass+1)) || fail=$((fail+1))
  echo "$r  $1 ${out:+-> $(echo "$last" | cut -c1-110)}"; }
su(){ $P -c "$1" >/dev/null; }
sq(){ $P -c "$1"; }
c(){ echo "c0000000-0000-0000-0000-00000000000$1"; }

echo "--- 008: no eliminations"
PUB=$(sq "select published_through from season_settings")
E1=$((PUB+1)); E2=$((PUB+2))
R8=a8000000-0000-0000-0000-000000000001
su "insert into betting_rounds(id,name,episodes,opens_at,status) values ('$R8','Round 8',array[$E1,$E2],now()-interval '1 hour','open')"
t "B bets 100 on Ben" $B "select place_survival_bet('$R8','$(c 2)',100,true)" ok
su "update betting_rounds set closes_at=now() where id='$R8'"
BB=$(sq "select balance_of('$B')")
su "insert into contestant_results(contestant_id, eliminated_episode) values ('$(c 7)',$E1)"
t "member can't read episode flags" $B "select count(*) from episode_flags" "=0"
t "member can't set the flag" $B "select set_no_eliminations($E2,true)" fail
t "member can't call approve_results" $B "select approve_results($E2)" fail
t "nobody can call the core directly" $A "select approve_results_core($E2)" fail
t "approve refuses an unconfirmed empty episode" $A "select approve_results($E2)" fail
t "flag refused where eliminations exist" $A "select set_no_eliminations($E1,true)" fail
t "admin flags Ep $E2 no eliminations" $A "select set_no_eliminations($E2,true)" ok
t "approve through Ep $E2 works" $A "select approve_results($E2) is not null" "=t"
t "Ben survived: B won" $B "select outcome from survival_bets where round_id='$R8' and user_id='$B'" "=won"
t "B +100" $B "select balance from my_wallet()" "=$((BB+100))"
t "twist posted once" $B "select count(*) from activity where kind='twist' and body like '%Episode $E2.'" "=1"
t "approve again" $A "select approve_results($E2) is not null" "=t"
t "no double pay" $B "select balance from my_wallet()" "=$((BB+100))"
t "twist still posted once" $B "select count(*) from activity where kind='twist'" "=1"
t "can't flag a published episode" $A "select set_no_eliminations($E2,false)" fail
t "flag + eliminations conflict refused" $A "insert into episode_flags(episode,no_eliminations) values ($((E2+1)),true); insert into contestant_results(contestant_id,eliminated_episode) values ('$(c 5)',$((E2+1))); select approve_results($((E2+1)))" fail

echo "--- 009: schedule, break, no-spoilers, jackpot tiers"
R9=a9000000-0000-0000-0000-000000000001
R10=a9000000-0000-0000-0000-000000000002
E3=$((E2+3))
su "insert into betting_rounds(id,name,episodes,opens_at,closes_at,status) values ('$R9','Round 9',array[$E3],now()-interval '1 hour',now()+interval '1 day','open')"
su "insert into betting_rounds(id,name,episodes,status) values ('$R10','Round 10',array[$((E3+1))],'open')"
t "bet without the pledge refused" $B "select place_survival_bet('$R9','$(c 2)',50,false)" fail
t "old 3-argument call refused" $B "select place_survival_bet('$R9','$(c 2)',50)" fail
t "bet with the pledge accepted" $B "select place_survival_bet('$R9','$(c 2)',50,true)" ok
t "pledge recorded" $B "select no_spoilers_at is not null from survival_bets where round_id='$R9' and user_id='$B'" "=t"
t "nobody can call the core bet function" $B "select place_survival_bet_core('$R9','$(c 4)',50)" fail
su "insert into questions(id,prompt,options,round_id,locks_at) values ('b9000000-0000-0000-0000-000000000001','Who wins?',array['a','b'],'$R9',now()+interval '1 day')"
t "prop without pledge refused" $C "select place_prediction('b9000000-0000-0000-0000-000000000001',0,50,false)" fail
t "prop with pledge accepted" $C "select place_prediction('b9000000-0000-0000-0000-000000000001',0,50,true) is not null" "=t"
su "update season_settings set break_starts_at=now()-interval '1 hour', break_ends_at=now()+interval '1 day'"
t "no bets during the break" $D "select place_survival_bet('$R9','$(c 4)',50,true)" fail
t "no props during the break" $D "select place_prediction('b9000000-0000-0000-0000-000000000001',0,50,true)" fail
t "round shows closed during the break" $D "select accepting from my_round('$R9')" "=f"
su "insert into betting_rounds(id,name,episodes,opens_at,status) values ('a9000000-0000-0000-0000-000000000003','Round 11',array[90],now()-interval '1 hour','open')"
t "no round snapshot (bailout) during break" $D "select count(*) from my_round('a9000000-0000-0000-0000-000000000003'); select count(*) from round_entries where round_id='a9000000-0000-0000-0000-000000000003'" "=0"
su "delete from betting_rounds where id='a9000000-0000-0000-0000-000000000003'"
su "update season_settings set break_starts_at=null, break_ends_at=null"
t "after the break bets work" $D "select place_survival_bet('$R9','$(c 4)',50,true)" ok
su "update betting_rounds set closes_at=now()-interval '1 second' where id='$R9'"
t "round locked at its close time" $D "select place_survival_bet('$R9','$(c 5)',50,true)" fail
t "next round not open yet" $D "select opens_at is null from betting_rounds where id='$R10'" "=t"
t "admin flags Ep $E3" $A "select set_no_eliminations($((E2+1)),false); select set_no_eliminations($E3,true)" ok
su "delete from contestant_results where eliminated_episode=$((E2+1)); delete from episode_flags where episode=$((E2+1)); insert into episode_flags(episode,no_eliminations) values ($((E2+1)),true),($((E2+2)),true) on conflict (episode) do update set no_eliminations=true"
t "approve through Ep $E3" $A "select (approve_results($E3)->>'opened')" "=$R10"
t "next round opened automatically" $D "select opens_at <= now() from betting_rounds where id='$R10'" "=t"
t "tiers out of order refused" $A "update jackpot_tiers set closes_at = (select closes_at from jackpot_tiers where tier=3) + interval '1 day' where tier=2" fail
t "member can't edit tiers or read the log" $B "select count(*) from jackpot_tier_log" "=0"
t "admin moves tiers 2-5 together" $A "update jackpot_tiers set closes_at = now() + interval '20 days' where tier >= 2" ok
t "tier change logged" $A "select count(*) >= 4 from jackpot_tier_log" "=t"
t "member can't post fraud alert" $B "select post_spoiler_fraud()" fail
t "admin posts fraud alert" $A "select post_spoiler_fraud('$B')" ok
t "fraud alert in feed" $C "select body from activity where kind='fraud'" "=🚨 SPOILER FRAUD INVESTIGATION OPENED. Person of interest: Bob."

echo "--- 010: Going Home bets, privacy, reveals"
su "update season_settings set break_starts_at=null, break_ends_at=null"
G=a1000000-0000-0000-0000-000000000001
PUB=$(sq "select published_through from season_settings"); G1=$((PUB+1)); G2=$((PUB+2))
su "insert into contestants(id,number,name,country) values
  ('d0000000-0000-0000-0000-000000000001',101,'Alpha','Alphaland'),('d0000000-0000-0000-0000-000000000002',102,'Bravo','Bravonia'),
  ('d0000000-0000-0000-0000-000000000003',103,'Charlie','Charlistan'),('d0000000-0000-0000-0000-000000000004',104,'Delta','Deltaria'),
  ('d0000000-0000-0000-0000-000000000005',105,'Echo','Echoland')"
k(){ echo "d0000000-0000-0000-0000-00000000000$1"; }
su "insert into betting_rounds(id,name,episodes,opens_at,closes_at,status) values ('$G','Round G',array[$G1,$G2],now()-interval '1 hour',now()+interval '1 hour','open')"
BB=$(sq "select balance_of('$B')"); CB=$(sq "select balance_of('$C')"); DB=$(sq "select balance_of('$D')")
t "no pledge refused" $B "select place_going_home('$G','$(k 1)',100,false)" fail
t "B: Going Home on Alpha 100" $B "select place_going_home('$G','$(k 1)',100,true)" ok
t "B: Going Home on Bravo 50" $B "select place_going_home('$G','$(k 2)',50,true)" ok
t "B: Going Home on Charlie 50" $B "select place_going_home('$G','$(k 3)',50,true)" ok
t "4th Going Home bet rejected" $B "select place_going_home('$G','$(k 4)',50,true)" fail
t "changing an existing bet is fine" $B "select place_going_home('$G','$(k 3)',100,true)" ok
t "bad wager step rejected" $C "select place_going_home('$G','$(k 1)',75,true)" fail
t "over-allowance rejected" $C "select place_going_home('$G','$(k 1)',100000,true)" fail
ALLOW=$(sq "select allowance from round_entries where round_id='$G' and user_id='$C'")
t "C: Going Home on Alpha 300" $C "select place_going_home('$G','$(k 1)',300,true)" ok
t "C hedges: survival on Alpha too" $C "select place_survival_bet('$G','$(k 1)',100,true)" ok
t "allowance counts Going Home" $C "select spent from my_round('$G')" "=400"
t "D: Going Home on Delta 150" $D "select place_going_home('$G','$(k 4)',150,true)" ok
t "pending stake counts Going Home" $D "select pending from my_wallet()" "=150"
t "members can't see open-round Going Home picks" $C "select count(*) from going_home_bets where user_id<>'$C'" "=0"
t "members can't see open-round survival picks" $B "select count(*) from survival_bets where round_id='$G' and user_id<>'$B'" "=0"
t "teaser posted without picks" $C "select body from activity where kind='bets' and user_id='$C'" "=💸 Cat just placed 2 bets in Round G. Picks revealed at lock."
t "teaser names no contestant" $B "select count(*) from activity where kind='bets' and (body like '%Alpha%' or body like '%#101%')" "=0"
t "no hedge alert before lock" $B "select sweep_round_locks(); select count(*) from activity where kind='hedge'" "=0"
t "pot is visible (total only)" $D "select going_home_pot('$G')" "=700"
su "update betting_rounds set closes_at=now()-interval '1 second' where id='$G'"
t "bet after lock rejected" $D "select place_going_home('$G','$(k 5)',50,true)" fail
t "sweep at lock" $B "select sweep_round_locks() >= 1" "=t"
t "hedge alert posted once" $B "select count(*) from activity where kind='hedge'" "=1"
t "hedge alert text" $B "select body from activity where kind='hedge'" "=🧐 HEDGE ALERT: Cat hedged on #101 Alphaland. Coward."
t "sweep again: still one hedge alert" $B "select sweep_round_locks(); select count(*) from activity where kind='hedge'" "=1"
t "picks cards: one per player" $B "select count(*) from activity where kind='picks' and ref like 'picks:$G:%'" "=3"
t "picks visible after lock" $B "select count(*) from going_home_bets where round_id='$G'" "=5"
# Ep G1: Alpha quits (counts as eliminated), Bravo medical (void). Ep G2: nobody.
su "insert into contestant_results(contestant_id,eliminated_episode,exit_reason) values ('$(k 1)',$G1,'quit'),('$(k 2)',$G1,'medical')"
su "insert into episode_flags(episode,no_eliminations) values ($G2,true)"
t "preview includes Going Home" $A "select jsonb_array_length(preview_results($G2)->'going_home')" "=5"
t "approve through Ep $G2" $A "select approve_results($G2) is not null" "=t"
# Pot: losers Charlie(B 100) + Delta(D 150) = 250; winners on Alpha: B 100, C 300 (win 400)
# B = 250*100/400 = 62, C = 187 + leftover 1 = 188; Bravo medical = void.
t "quit = win (B +62)" $B "select payout from going_home_bets where round_id='$G' and user_id='$B' and contestant_id='$(k 1)'" "=62"
t "C gets 188 (incl. leftover)" $C "select payout from going_home_bets where round_id='$G' and user_id='$C'" "=188"
t "medical = void" $B "select outcome from going_home_bets where round_id='$G' and contestant_id='$(k 2)'" "=void"
t "loser pays stake" $D "select payout from going_home_bets where round_id='$G' and user_id='$D'" "=-150"
t "C survival on Alpha lost" $C "select outcome from survival_bets where round_id='$G' and user_id='$C'" "=lost"
t "B balance: +62 -100 (Charlie)" $B "select balance from my_wallet()" "=$((BB-38))"
t "C balance: +188 -100 (hedge lost)" $C "select balance from my_wallet()" "=$((CB+88))"
t "D balance: -150" $D "select balance from my_wallet()" "=$((DB-150))"
t "exit reason published" $B "select exit_reason from contestants where id='$(k 1)'" "=quit"
t "approve twice: no double pay" $A "select approve_results($G2) is not null" "=t"
t "B unchanged" $B "select balance from my_wallet()" "=$((BB-38))"
t "one ledger row per Going Home bet" $A "select count(*) from ledger where kind='going_home'" "=4"

echo "--- 010: pool edge cases"
H=a1000000-0000-0000-0000-000000000002; G3=$((G2+1))
su "insert into betting_rounds(id,name,episodes,opens_at,closes_at,status) values ('$H','Round H',array[$G3],now()-interval '1 hour',now()+interval '1 hour','open')"
t "B: 100 on Charlie" $B "select place_going_home('$H','$(k 3)',100,true)" ok
t "C: 50 on Charlie" $C "select place_going_home('$H','$(k 3)',50,true)" ok
t "D: 50 on Echo" $D "select place_going_home('$H','$(k 5)',50,true)" ok
t "D: 50 on Delta" $D "select place_going_home('$H','$(k 4)',50,true)" ok
su "update betting_rounds set closes_at=now()-interval '1 second' where id='$H'"
su "insert into contestant_results(contestant_id,eliminated_episode) values ('$(k 3)',$G3)"
t "approve Ep $G3" $A "select approve_results($G3) is not null" "=t"
# losers 100, winners 150: B 100*100/150=66, C 100*50/150=33, leftover 1 -> B (largest)
t "rounding: B gets 66 + leftover 1" $B "select payout from going_home_bets where round_id='$H' and user_id='$B'" "=67"
t "rounding: C gets 33" $C "select payout from going_home_bets where round_id='$H' and user_id='$C'" "=33"
t "winners take exactly the losing stakes" $A "select sum(payout) from going_home_bets where round_id='$H'" "=0"
J=a1000000-0000-0000-0000-000000000003; G4=$((G3+1))
su "insert into betting_rounds(id,name,episodes,opens_at,closes_at,status) values ('$J','Round J',array[$G4],now()-interval '1 hour',now()+interval '1 hour','open')"
JB=$(sq "select balance_of('$B')")
t "B: 100 on Echo" $B "select place_going_home('$J','$(k 5)',100,true)" ok
su "update betting_rounds set closes_at=now()-interval '1 second' where id='$J'; insert into episode_flags(episode,no_eliminations) values ($G4,true)"
t "approve Ep $G4 (nobody out)" $A "select approve_results($G4) is not null" "=t"
t "nobody wins = refund" $B "select outcome from going_home_bets where round_id='$J'" "=void"
t "B refunded" $B "select balance from my_wallet()" "=$JB"
K=a1000000-0000-0000-0000-000000000004
su "insert into betting_rounds(id,name,episodes,opens_at,closes_at,status,practice) values ('$K','Practice K',array[99],now()-interval '1 hour',now()+interval '1 hour','open',true)"
KB=$(sq "select count(*) from ledger")
t "practice Going Home bet" $B "select place_going_home('$K','$(k 4)',100,true)" ok
t "practice survival bet" $C "select place_survival_bet('$K','$(k 4)',100,true)" ok
t "finish practice: Delta out" $A "select finish_practice_round('$K', array['$(k 4)']::uuid[]) is not null" "=t"
t "practice Going Home won" $B "select outcome from going_home_bets where round_id='$K'" "=won"
t "practice writes no ledger rows" $A "select count(*) from ledger" "=$KB"

echo "--- 010: jackpot sealed"
su "update jackpot_tiers set closes_at = now() + interval '5 days'"
F2=00000000-0000-0000-0000-0000000000f2
su "insert into auth.users (id,email) values ('$F2','fran@x.com'); update profiles set display_name='Fran' where id='$F2'"
t "Fran buys a ticket" $F2 "select lock_jackpot_ticket('$(k 5)')" "=$(sq "select amount from jackpot_tiers where tier=1")"
t "ticket post: tier + amount, no pick" $B "select body from activity where kind='ticket' and user_id='$F2'" "=🎟️🔒 Fran just locked in a $(sq "select title from jackpot_tiers where tier=1") Mega Jackpot ticket for $(sq "select to_char(amount,'FM999,999') from jackpot_tiers where tier=1") BB. Pick sealed until the finale."
t "member can't see others' picks" $B "select count(contestant) from jackpot_board() where user_id<>'$B'" "=0"
t "member can't see others' ticket status" $B "select count(status) from jackpot_board() where user_id<>'$B'" "=0"
t "member sees own pick" $B "select count(contestant) from jackpot_board() where user_id='$B'" "=1"
t "admin sees all" $A "select count(contestant) = count(*) from jackpot_board()" "=t"
t "collapse posts never name the pick" $B "select count(*) from activity where kind='collapse' and body not like '%sealed until the finale%' and created_at > now() - interval '1 hour'" "=0"
t "no tickets after all tiers close" $A "update jackpot_tiers set closes_at = now() - interval '1 minute'" ok
su "insert into auth.users (id,email) values ('00000000-0000-0000-0000-0000000000f1','late@x.com')"
t "late buyer refused" 00000000-0000-0000-0000-0000000000f1 "select lock_jackpot_ticket('$(k 5)')" fail
t "still sealed after sales close" $B "select count(contestant) from jackpot_board() where user_id<>'$B'" "=0"
L=a1000000-0000-0000-0000-000000000005; G5=$((G4+1))
su "insert into betting_rounds(id,name,episodes,opens_at,closes_at,status,is_finale) values ('$L','Finale',array[$G5],now()-interval '2 hour',now()-interval '1 hour','open',true); insert into episode_flags(episode,no_eliminations) values ($G5,true)"
t "finale approval" $A "select approve_results($G5) is not null" "=t"
t "reveal card posted once" $B "select count(*) from activity where kind='reveal'" "=1"
t "picks visible after the finale" $B "select count(contestant) = count(*) from jackpot_board()" "=t"

echo "--- 010: credit drop roast"
su "insert into ledger(user_id,amount,kind,ref) values ('$B', 1000 - (select balance_of('$B')), 'adjustment', 'test-reset-b')"
t "B at A rating" $B "select credit_rating((select balance from my_wallet()))" "=A"
su "update season_settings set transfer_limit=500"
t "B sends 1 BB (drops to BBB)" $B "select send_bb('$C',1,'gift') is not null" "=t"
t "roast posted" $C "select body from activity where kind='downgrade' order by id desc limit 1" "=📉 Bob's credit just dropped to BBB. Generosity is not a financial strategy."
t "no roast without a drop" $B "select send_bb('$C',1,'gift'); select count(*) from activity where kind='downgrade' and body like '📉 Bob%'" "=1"

echo "--- 011: journal notes"
su "insert into journal_notes(round_id, lore) select id, 'secret lore' from betting_rounds limit 1 on conflict (round_id) do update set lore='secret lore'"
t "members can't read notes" $B "select count(*) from journal_notes" "=0"
t "members can't write notes" $B "insert into journal_notes(round_id) select id from betting_rounds limit 1" fail
t "admin reads notes" $A "select count(*) > 0 from journal_notes" "=t"

echo "--- 012: watched through"
W=$($P -c "select published_through from season_settings where id=1")
t "admin sets watched through" $A "update season_settings set watched_through = $W where id = 1" ok
t "can't set below published" $A "update season_settings set watched_through = $W - 1 where id = 1" fail
t "can't enter an unwatched elimination" $A "insert into contestant_results(contestant_id, eliminated_episode) select id, $W + 1 from contestants where status = 'active' limit 1 on conflict (contestant_id) do update set eliminated_episode = excluded.eliminated_episode" fail
t "can't flag an unwatched episode" $A "insert into episode_flags(episode,no_eliminations) values ($W + 1, true)" fail
t "can't approve an unwatched episode" $A "select approve_results($W + 1)" fail
t "members can't change it" $B "update season_settings set watched_through = 99 where id = 1; select watched_through from season_settings where id = 1" "=$W"
t "after watching, flag allowed" $A "update season_settings set watched_through = $W + 1 where id = 1; insert into episode_flags(episode,no_eliminations) values ($W + 1, true) on conflict (episode) do update set no_eliminations = true" ok
echo "=== $pass passed, $fail failed"
