import type { Contestant } from "@/lib/types";

export function ContestantFace({ c }: { c: Contestant }) {
  return (
    <>
      <span className="photo">
        {c.photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.photo_url} alt="" loading="lazy" decoding="async" width={240} height={240} />
        ) : (
          <span aria-hidden="true">👤</span>
        )}
      </span>
      <span className="num">#{c.number}</span>
      {c.eliminated && <span className="stamp">Eliminated</span>}
    </>
  );
}
