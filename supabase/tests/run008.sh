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
t "B bets 100 on Ben" $B "select place_survival_bet('$R8','$(c 2)',100)" ok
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
echo "=== $pass passed, $fail failed"
