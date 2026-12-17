#!/bin/bash
# Usage: supabase/tests/run008.sh <repo>
# Builds on run004.sh (all earlier migrations and tests), then applies 008+
# twice each and tests the new rules.
R=$1; T=$(dirname "$0")
bash $T/run004.sh $R | tail -1
P="psql -h /var/tmp/bgw-pg -p 5499 -U postgres -q -At -d e"
for f in $R/supabase/migrations/008_*.sql $R/supabase/migrations/009_*.sql; do
  [ -f "$f" ] || continue
  for i in 1 2; do
    out=$($P -v ON_ERROR_STOP=1 -f $f 2>&1 | grep -v NOTICE)
    [ -n "$(echo "$out" | grep -i error)" ] && { echo "$(basename $f) run $i failed: $out"; exit 1; }
  done
  echo "PASS  $(basename $f) ran twice"
done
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
echo "=== $pass passed, $fail failed"
