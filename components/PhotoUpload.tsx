"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/** Shrinks a photo to a square JPEG in the browser, uploads it to Storage,
 *  then hands the public URL to a server action to save. */
async function squareJpeg(file: File, size = 512): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(size, side);
  const c = canvas.getContext("2d")!;
  c.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Could not read that image."))), "image/jpeg", 0.85));
}

export function PhotoUpload({
  folder,
  save,
  label = "Upload photo",
}: {
  /** e.g. "avatars/<user id>" or "contestants" */
  folder: string;
  save: (url: string) => Promise<void>;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [error, setError] = useState("");

  async function onPick(file: File | undefined) {
    if (!file) return;
    setState("busy");
    setError("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("Pick an image file.");
      const blob = await squareJpeg(file);
      const supabase = createClient();
      const path = `${folder}/${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage.from("photos").upload(path, blob, {
        contentType: "image/jpeg",
        cacheControl: "31536000",
      });
      if (upErr) throw upErr;
      const { data } = supabase.storage.from("photos").getPublicUrl(path);
      await save(data.publicUrl);
      setState("idle");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
      setState("error");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => onPick(e.target.files?.[0])} />
      <button type="button" className="secondary" disabled={state === "busy"} onClick={() => input.current?.click()}>
        {state === "busy" ? "Uploading…" : label}
      </button>
      {state === "error" && <p className="error">{error}</p>}
    </div>
  );
}
