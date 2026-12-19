import mongoose, { Schema, type Document, type Model } from "mongoose";
import {
  CANONICAL_TOPICS,
  DEFAULT_TASK_CATEGORIES,
  DEFAULT_TIMEZONE,
  PRIORITIES,
  type Priority,
} from "@/lib/constants";

export interface IUserSettings extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  dailyDsaTarget: number;
  timezone: string;
  theme: "light" | "dark" | "system";
  autoScheduleDsa: boolean;
  topicOrder: string[];
  taskCategories: string[];
  defaultPriority: Priority;
  autoGenerateRecurring: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSettingsSchema = new Schema<IUserSettings>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    dailyDsaTarget: {
      type: Number,
      required: true,
      default: 2,
      min: 1,
      max: 15,
    },
    timezone: {
      type: String,
      required: true,
      default: DEFAULT_TIMEZONE,
      trim: true,
    },
    theme: {
      type: String,
      enum: ["light", "dark", "system"],
      default: "system",
    },
    autoScheduleDsa: {
      type: Boolean,
      default: true,
    },
    topicOrder: {
      type: [String],
      default: () => [...CANONICAL_TOPICS],
    },
    taskCategories: {
      type: [String],
      default: () => [...DEFAULT_TASK_CATEGORIES],
    },
    defaultPriority: {
      type: String,
      enum: PRIORITIES,
      default: "medium",
    },
    autoGenerateRecurring: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

export const UserSettings: Model<IUserSettings> =
  mongoose.models.UserSettings ||
  mongoose.model<IUserSettings>("UserSettings", UserSettingsSchema);
