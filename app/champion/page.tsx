import { redirect } from "next/navigation";

// The changeable champion pick became the Mega Jackpot.
export default function ChampionPage() {
  redirect("/jackpot");
}
