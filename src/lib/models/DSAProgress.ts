import mongoose, { Schema, type Document, type Model } from "mongoose";
import { DSA_STATUSES, type DSAStatus } from "@/lib/constants";

export interface IDSAProgress extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  problemId: mongoose.Types.ObjectId;
  status: DSAStatus;
  assignedDate?: string; // YYYY-MM-DD (first/current assigned date)
  solvedDate?: string; // YYYY-MM-DD (local date when solved)
  completedAt?: Date;
  lastAttemptedAt?: Date;
  notes: string;
  needsRevision: boolean;
  timeSpentMinutes?: number;
  attemptsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const DSAProgressSchema = new Schema<IDSAProgress>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    problemId: {
      type: Schema.Types.ObjectId,
      ref: "DSAProblem",
      required: true,
    },
    status: {
      type: String,
      enum: DSA_STATUSES,
      default: "not_started",
      required: true,
    },
    assignedDate: {
      type: String,
      trim: true,
    },
    solvedDate: {
      type: String,
      trim: true,
    },
    completedAt: {
      type: Date,
    },
    lastAttemptedAt: {
      type: Date,
    },
    notes: {
      type: String,
      default: "",
      maxlength: 10000,
    },
    needsRevision: {
      type: Boolean,
      default: false,
    },
    timeSpentMinutes: {
      type: Number,
      min: 0,
      max: 1440,
    },
    attemptsCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

DSAProgressSchema.index({ userId: 1, problemId: 1 }, { unique: true });
DSAProgressSchema.index({ userId: 1, status: 1 });
DSAProgressSchema.index({ userId: 1, solvedDate: 1 });
DSAProgressSchema.index({ userId: 1, needsRevision: 1 });

export const DSAProgress: Model<IDSAProgress> =
  mongoose.models.DSAProgress ||
  mongoose.model<IDSAProgress>("DSAProgress", DSAProgressSchema);
