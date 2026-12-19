import { readFileSync, existsSync } from "fs";
import path from "path";
import mongoose from "mongoose";
import { ensureAdminUser, ensureNeetCode150Seeded } from "../src/services/bootstrap";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf-8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  loadEnvLocal();
  if (!process.env.MONGODB_URI) {
    console.error(
      "Error: MONGODB_URI is not set. Add it to .env.local or your environment."
    );
    process.exit(1);
  }

  console.log("Seeding DAYFLOW database...");
  const dsa = await ensureNeetCode150Seeded();
  console.log(`NeetCode 150: ${dsa.total} total (${dsa.inserted} newly inserted).`);

  const admin = await ensureAdminUser();
  if (admin.email) {
    console.log(
      `Admin user: ${admin.email} (${admin.created ? "created" : "already exists"}).`
    );
  } else {
    console.log(
      "Admin user skipped: set ADMIN_EMAIL and ADMIN_PASSWORD in .env.local."
    );
  }

  await mongoose.disconnect();
  console.log("Seed completed successfully.");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
