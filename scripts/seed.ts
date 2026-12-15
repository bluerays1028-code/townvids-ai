import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import fs from "fs";
import path from "path";

const db = new PrismaClient();

async function main() {
  const ownerEmail = (process.env.OWNER_EMAIL || "bluerays1028@gmail.com").toLowerCase();

  const existing = await db.user.findUnique({ where: { email: ownerEmail } });
  let setupToken = existing?.setupToken ?? "";
  if (!existing) {
    setupToken = crypto.randomBytes(24).toString("base64url");
    await db.user.create({
      data: {
        email: ownerEmail,
        name: "Owner",
        role: "OWNER",
        plan: "PREMIUM",
        emailVerified: true,
        setupToken,
      },
    });
    console.log(`Owner account created: ${ownerEmail}`);
  } else if (existing.role !== "OWNER") {
    await db.user.update({ where: { id: existing.id }, data: { role: "OWNER", plan: "PREMIUM" } });
  }

  if (setupToken) {
    fs.writeFileSync(path.join(process.cwd(), "OWNER_SETUP_TOKEN.txt"), setupToken + "\n");
    console.log("\n=== OWNER SETUP TOKEN ===");
    console.log(setupToken);
    console.log("Open /owner-setup and enter this token to set your password.");
    console.log("Saved in OWNER_SETUP_TOKEN.txt (never committed).\n");
  } else {
    console.log("Owner password already set.");
  }

  const plans = [
    { id: "FREE", name: "Free", priceCents: 0, dailyVideos: 2, monthlyVideos: 20, maxDuration: 30, afkAllowed: false, socialAllowed: false, aiModels: "builtin", sortOrder: 0, features: JSON.stringify(["2 videos per day", "Up to 30s videos", "AI story, voices, subtitles and music", "Personal video library"]) },
    { id: "PRO", name: "Pro", priceCents: 1900, dailyVideos: 10, monthlyVideos: 200, maxDuration: 60, afkAllowed: true, socialAllowed: true, aiModels: "builtin,ai-video", sortOrder: 1, features: JSON.stringify(["10 videos per day", "Up to 60s videos", "AFK cloud generator", "Auto publish to YouTube, TikTok and Instagram", "Saved prompt library"]) },
    { id: "PREMIUM", name: "Premium", priceCents: 4900, dailyVideos: 40, monthlyVideos: 900, maxDuration: 300, afkAllowed: true, socialAllowed: true, aiModels: "builtin,ai-video,premium-models", sortOrder: 2, features: JSON.stringify(["40 videos per day", "Up to 300s videos", "Priority render queue", "Premium AI video models", "Full social automation"]) },
  ];
  for (const p of plans) {
    // Upgrade the old 90s Premium limit once, without overwriting other admin edits.
    const existingPlan = await db.plan.findUnique({ where: { id: p.id } });
    await db.plan.upsert({
      where: { id: p.id },
      update: p.id === "PREMIUM" && existingPlan && existingPlan.maxDuration <= 90 ? { maxDuration: 300, features: p.features } : {},
      create: { ...p, interval: "month", active: true },
    });
  }
  console.log("Plans ready.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
