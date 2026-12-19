import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ITaskOccurrence extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  taskId: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD local date for this occurrence
  status: "pending" | "completed" | "skipped";
  completedAt?: Date;
  timeSpentMinutes?: number;
  titleSnapshot: string;
  categorySnapshot: string;
  prioritySnapshot: string;
  estimatedMinutesSnapshot?: number;
  createdAt: Date;
  updatedAt: Date;
}

const TaskOccurrenceSchema = new Schema<ITaskOccurrence>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    taskId: {
      type: Schema.Types.ObjectId,
      ref: "Task",
      required: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    status: {
      type: String,
      enum: ["pending", "completed", "skipped"],
      default: "pending",
    },
    completedAt: {
      type: Date,
    },
    timeSpentMinutes: {
      type: Number,
      min: 0,
      max: 1440,
    },
    titleSnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    categorySnapshot: {
      type: String,
      required: true,
      trim: true,
    },
    prioritySnapshot: {
      type: String,
      default: "medium",
    },
    estimatedMinutesSnapshot: {
      type: Number,
    },
  },
  { timestamps: true }
);

// Prevent duplicate occurrences for the same task & calendar day
TaskOccurrenceSchema.index({ userId: 1, taskId: 1, date: 1 }, { unique: true });
TaskOccurrenceSchema.index({ userId: 1, date: 1, status: 1 });

export const TaskOccurrence: Model<ITaskOccurrence> =
  mongoose.models.TaskOccurrence ||
  mongoose.model<ITaskOccurrence>("TaskOccurrence", TaskOccurrenceSchema);
