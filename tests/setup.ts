import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { User } from "@/lib/models/User";
import { hashPassword } from "@/lib/auth";
import { ensureUserSettings } from "@/services/bootstrap";

let mongoServer: MongoMemoryServer | null = null;

export async function connectTestDB() {
  if (mongoose.connection.readyState === 1) return;
  mongoServer = await MongoMemoryServer.create();
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;
  process.env.MONGODB_DB = "dayflow_test";
  process.env.AUTH_SECRET = "test-secret-at-least-32-characters-long-123456";
  await mongoose.connect(uri, { dbName: "dayflow_test" });
}

export async function clearTestDB() {
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

export async function disconnectTestDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongoServer) {
    await mongoServer.stop();
    mongoServer = null;
  }
}

export async function createTestUser(email = "tester@dayflow.local") {
  const passwordHash = await hashPassword("StrongPass123!");
  const user = await User.create({
    email,
    passwordHash,
    name: "Tester",
    role: "admin",
  });
  await ensureUserSettings(user._id.toString());
  return user._id.toString();
}
