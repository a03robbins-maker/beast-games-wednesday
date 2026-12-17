/** Required pledge on every bet form. The database refuses bets without it. */
export function NoSpoilers() {
  return (
    <label className="pledge">
      <input type="checkbox" name="no_spoilers" value="yes" required />
      <span>🙈 <strong>No spoilers:</strong> I haven&apos;t watched ahead.</span>
    </label>
  );
}
