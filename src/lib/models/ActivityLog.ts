import mongoose, { Schema, type Document, type Model } from "mongoose";

export type ActivityType =
  | "dsa_assigned"
  | "dsa_attempted"
  | "dsa_solved"
  | "dsa_reopened"
  | "dsa_revision"
  | "lesson_completed"
  | "lesson_reopened"
  | "task_completed"
  | "task_reopened"
  | "course_created"
  | "task_created";

export interface IActivityLog extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: ActivityType;
  date: string; // YYYY-MM-DD local date
  entityType: "dsa" | "course" | "lesson" | "task";
  entityId: mongoose.Types.ObjectId;
  title: string;
  durationMinutes?: number;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      required: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    entityType: {
      type: String,
      enum: ["dsa", "course", "lesson", "task"],
      required: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    durationMinutes: {
      type: Number,
      min: 0,
    },
    metadata: {
      type: Schema.Types.Mixed,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

ActivityLogSchema.index({ userId: 1, date: -1 });
ActivityLogSchema.index({ userId: 1, type: 1, date: -1 });

export const ActivityLog: Model<IActivityLog> =
  mongoose.models.ActivityLog ||
  mongoose.model<IActivityLog>("ActivityLog", ActivityLogSchema);
