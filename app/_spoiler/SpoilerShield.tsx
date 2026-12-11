import Link from "next/link";
import { formatEpisodes } from "@/lib/economy";
import type { Round } from "@/lib/types";
import { SubmitButton } from "@/components/Buttons";
import { revealRound } from "./actions";

/** Full-page cover shown instead of anything that could spoil a round the
 *  member may not have watched yet. */
export function SpoilerShield({ round, next }: { round: Round; next: string }) {
  return (
    <main className="narrow stack center" style={{ gap: 18, paddingTop: 40, paddingBottom: 120 }}>
      <div style={{ fontSize: "4rem" }} aria-hidden="true">🙈</div>
      <p className="kicker">Spoiler shield</p>
      <h1><span className="metal">{round.name} results are in</span></h1>
      <p className="muted" style={{ margin: 0 }}>
        Haven&apos;t watched {formatEpisodes(round.episodes).toLowerCase()} yet? We&apos;ve hidden the leaderboard,
        the feed, eliminations and the Journal so nothing gets spoiled.
      </p>
      <form action={revealRound} className="stack" style={{ gap: 10 }}>
        <input type="hidden" name="round_id" value={round.id} />
        <input type="hidden" name="next" value={next} />
        <SubmitButton className="btn-gold btn-huge" pending="Lowering the shield…">I&apos;ve watched. Show me</SubmitButton>
      </form>
      <p className="small muted" style={{ margin: 0 }}>
        Still need to watch? Come back after. Meanwhile you can check the <Link href="/event">next watch party</Link> or{" "}
        <Link href="/rules">how it works</Link>. RSVP &ldquo;going&rdquo; to a party and you&apos;ll skip this screen for that round.
      </p>
    </main>
  );
}
