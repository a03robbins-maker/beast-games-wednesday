"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/Buttons";
import { MEMOS } from "@/lib/economy";
import { sendBB } from "./actions";

export function SendForm({ to, name, left }: { to: string; name: string; left: number }) {
  const [amount, setAmount] = useState(Math.min(2, left));
  const [memo, setMemo] = useState(MEMOS[0]);
  if (left <= 0) return <p className="small muted" style={{ margin: 0 }}>BeastPay limit reached for this round. Your generosity has been capped for your own protection.</p>;
  return (
    <form action={sendBB} className="stack" style={{ gap: 8 }}>
      <p className="kicker" style={{ margin: 0 }}>BeastPay™ · Moving insignificant amounts of wealth</p>
      <input type="hidden" name="to" value={to} />
      <input type="hidden" name="amount" value={amount} />
      <div className="wagers" role="group" aria-label="Amount">
        {[1, 2].map((a) => (
          <button key={a} type="button" className="wager" aria-pressed={amount === a} disabled={a > left} onClick={() => setAmount(a)}>{a} BB</button>
        ))}
      </div>
      <label className="small">Memo
        <input name="memo" list="memos" maxLength={80} value={memo} onChange={(e) => setMemo(e.target.value)} />
      </label>
      <datalist id="memos">{MEMOS.map((m) => <option key={m} value={m} />)}</datalist>
      <SubmitButton className="secondary full" pending="Wiring funds…" done="✓ Sent" doneKey={`send-${to}`}>Send {amount} BB to {name}</SubmitButton>
    </form>
  );
}
