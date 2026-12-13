import { PrismaClient } from "@prisma/client";
import { processVideo } from "../lib/generation/pipeline";

const db = new PrismaClient();

async function main() {
  const owner = await db.user.findFirst({ where: { role: "OWNER" } });
  if (!owner) throw new Error("Run npm run setup first.");
  const v = await db.video.create({
    data: {
      userId: owner.id,
      title: "Pipeline check",
      prompt: "A Roblox character gets kicked out of a town and becomes rich.",
      style: "richpoor",
      environment: "brookhaven",
      characters: JSON.stringify(["cody", "mia", "rich"]),
      durationSec: 15,
      aspectRatio: "9:16",
      voice: "narrator",
      engine: "builtin",
      status: "QUEUED",
      source: "TEST",
    },
  });
  console.log("created", v.id);
  const t0 = Date.now();
  await processVideo(v.id);
  const done = await db.video.findUnique({ where: { id: v.id } });
  console.log("status", done?.status, "stage", done?.stage, "file", done?.filePath, "error", done?.error);
  console.log("seconds", ((Date.now() - t0) / 1000).toFixed(1));
  await db.$disconnect();
}

main();
