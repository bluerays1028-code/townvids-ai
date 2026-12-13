import fs from "fs/promises";

const QUEUE = "https://queue.fal.run";

export type FalSubmit = { request_id: string; status_url?: string; response_url?: string };

export function falConfigured(key?: string) {
  return Boolean(key && key.length > 10);
}

export async function falSubmit(opts: { key: string; model: string; prompt: string; aspectRatio: string; duration: number }): Promise<FalSubmit> {
  const res = await fetch(`${QUEUE}/${opts.model}`, {
    method: "POST",
    headers: { authorization: `Key ${opts.key}`, "content-type": "application/json" },
    body: JSON.stringify({
      prompt: opts.prompt,
      aspect_ratio: opts.aspectRatio,
      duration: String(Math.min(10, Math.max(5, Math.round(opts.duration)))),
      negative_prompt: "text artifacts, watermark, low quality, realistic humans",
    }),
  });
  if (!res.ok) throw new Error(`fal submit failed ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return (await res.json()) as FalSubmit;
}

export async function falPoll(opts: { key: string; statusUrl: string; timeoutMs?: number }): Promise<string> {
  const deadline = Date.now() + (opts.timeoutMs ?? 240000);
  while (Date.now() < deadline) {
    const res = await fetch(opts.statusUrl, { headers: { authorization: `Key ${opts.key}` } });
    if (!res.ok) throw new Error(`fal status ${res.status}`);
    const data = await res.json();
    const status = data.status as string;
    if (status === "COMPLETED") {
      const out = await fetch(data.response_url, { headers: { authorization: `Key ${opts.key}` } });
      const payload = await out.json();
      const url = payload?.video?.url || payload?.videos?.[0]?.url || payload?.output?.video?.url;
      if (!url) throw new Error("fal returned no video url");
      return url;
    }
    if (status === "FAILED" || status === "ERROR") throw new Error("fal generation failed");
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error("fal generation timed out");
}

export async function downloadTo(url: string, dest: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await fs.writeFile(dest, buf);
  return dest;
}
