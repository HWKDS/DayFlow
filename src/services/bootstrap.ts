import neetcode150Data from "../../data/neetcode150.json";
import { CANONICAL_TOPICS, DEFAULT_TIMEZONE, type Difficulty } from "@/lib/constants";
import { connectDB } from "@/lib/db";
import { User } from "@/lib/models/User";
import { UserSettings } from "@/lib/models/UserSettings";
import { DSAProblem } from "@/lib/models/DSAProblem";
import { hashPassword } from "@/lib/auth";
import { isMongoDuplicateKeyError } from "@/lib/utils";

export interface RawDSAProblem {
  slug: string;
  title: string;
  topic: string;
  topicOrder: number;
  problemOrder: number;
  globalOrder: number;
  difficulty: Difficulty;
  leetcodeUrl: string;
  neetcodeUrl?: string;
}

/**
 * Ensures the NeetCode 150 dataset is present in MongoDB.
 * Safe and idempotent — uses upsert by slug so existing documents are never duplicated.
 */
export async function ensureNeetCode150Seeded(): Promise<{
  total: number;
  inserted: number;
}> {
  await connectDB();
  const problems = neetcode150Data as RawDSAProblem[];

  const ops = problems.map((p) => ({
    updateOne: {
      filter: { slug: p.slug.toLowerCase() },
      update: {
        $setOnInsert: {
          slug: p.slug.toLowerCase(),
          title: p.title,
          topic: p.topic,
          topicOrder: p.topicOrder,
          problemOrder: p.problemOrder,
          globalOrder: p.globalOrder,
          difficulty: p.difficulty,
          leetcodeUrl: p.leetcodeUrl,
          neetcodeUrl: p.neetcodeUrl || "",
          source: "neetcode150",
        },
      },
      upsert: true,
    },
  }));

  const result = await DSAProblem.bulkWrite(ops, { ordered: false });
  const total = await DSAProblem.countDocuments();
  return { total, inserted: result.upsertedCount };
}

/**
 * Safely creates the initial admin user from ADMIN_EMAIL / ADMIN_PASSWORD
 * ONLY if no user with that email exists yet. Never overwrites existing passwords.
 */
export async function ensureAdminUser(): Promise<{
  created: boolean;
  email: string | null;
}> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    return { created: false, email: null };
  }

  await connectDB();

  const existing = await User.findOne({ email }).select("_id email").lean();
  if (existing) {
    await ensureUserSettings(existing._id.toString());
    return { created: false, email: existing.email };
  }

  try {
    const passwordHash = await hashPassword(password);
    const user = await User.create({
      email,
      passwordHash,
      name: email.split("@")[0] || "Admin",
      role: "admin",
    });
    await ensureUserSettings(user._id.toString());
    return { created: true, email: user.email };
  } catch (err) {
    if (isMongoDuplicateKeyError(err)) {
      return { created: false, email };
    }
    throw err;
  }
}

export async function ensureUserSettings(userId: string) {
  await connectDB();
  let settings = await UserSettings.findOne({ userId });
  if (!settings) {
    try {
      settings = await UserSettings.create({
        userId,
        dailyDsaTarget: 2,
        timezone: DEFAULT_TIMEZONE,
        theme: "system",
        autoScheduleDsa: true,
        topicOrder: [...CANONICAL_TOPICS],
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        settings = await UserSettings.findOne({ userId });
      } else {
        throw err;
      }
    }
  }
  return settings!;
}
