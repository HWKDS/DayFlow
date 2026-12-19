import mongoose, { Schema, type Document, type Model } from "mongoose";
import {
  PRIORITIES,
  RECURRENCE_TYPES,
  type Priority,
  type RecurrenceType,
} from "@/lib/constants";

export interface IRecurrenceRule {
  type: RecurrenceType;
  interval: number; // e.g., every 1 day, every 2 days, every 1 week
  daysOfWeek?: number[]; // 0=Sun..6=Sat for weekly/custom
  endDate?: string; // optional YYYY-MM-DD
}

export interface ITask extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  category: string;
  priority: Priority;
  dueDate?: string; // YYYY-MM-DD (for one-time tasks or start date of recurrence)
  estimatedMinutes?: number;
  recurrence: IRecurrenceRule;
  status: "active" | "completed" | "paused" | "archived";
  completedAt?: Date;
  completedDate?: string; // YYYY-MM-DD for one-time tasks
  startDate: string; // YYYY-MM-DD when task becomes active
  createdAt: Date;
  updatedAt: Date;
}

const RecurrenceRuleSchema = new Schema<IRecurrenceRule>(
  {
    type: {
      type: String,
      enum: RECURRENCE_TYPES,
      default: "none",
    },
    interval: {
      type: Number,
      default: 1,
      min: 1,
      max: 365,
    },
    daysOfWeek: {
      type: [Number],
      default: undefined,
    },
    endDate: {
      type: String,
      trim: true,
    },
  },
  { _id: false }
);

const TaskSchema = new Schema<ITask>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 250,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 3000,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      default: "Personal",
    },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: "medium",
    },
    dueDate: {
      type: String,
      trim: true,
    },
    estimatedMinutes: {
      type: Number,
      min: 1,
      max: 1440,
      default: 30,
    },
    recurrence: {
      type: RecurrenceRuleSchema,
      default: () => ({ type: "none", interval: 1 }),
    },
    status: {
      type: String,
      enum: ["active", "completed", "paused", "archived"],
      default: "active",
    },
    completedAt: {
      type: Date,
    },
    completedDate: {
      type: String,
      trim: true,
    },
    startDate: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
  },
  { timestamps: true }
);

TaskSchema.index({ userId: 1, status: 1, dueDate: 1 });
TaskSchema.index({ userId: 1, category: 1 });

export const Task: Model<ITask> =
  mongoose.models.Task || mongoose.model<ITask>("Task", TaskSchema);
