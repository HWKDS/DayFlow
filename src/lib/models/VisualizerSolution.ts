import mongoose, { Schema, type Document, type Model } from "mongoose";

export const VISUALIZER_LANGUAGES = [
  "javascript",
  "python",
  "c",
  "typescript",
  "cpp",
  "java",
] as const;

export type VisualizerLanguage = (typeof VISUALIZER_LANGUAGES)[number];

export interface IVisualizerSolution extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  problemId: mongoose.Types.ObjectId;
  problemSlug: string;
  title: string;
  language: VisualizerLanguage;
  code: string;
  customInput: string;
  notes: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const VisualizerSolutionSchema = new Schema<IVisualizerSolution>(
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
    problemSlug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    language: {
      type: String,
      enum: VISUALIZER_LANGUAGES,
      default: "javascript",
      required: true,
    },
    code: {
      type: String,
      required: true,
      maxlength: 30000,
    },
    customInput: {
      type: String,
      default: "",
      maxlength: 10000,
    },
    notes: {
      type: String,
      default: "",
      maxlength: 5000,
    },
    isDefault: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

VisualizerSolutionSchema.index({ userId: 1, problemId: 1, updatedAt: -1 });
VisualizerSolutionSchema.index({ userId: 1, problemSlug: 1 });

export const VisualizerSolution: Model<IVisualizerSolution> =
  mongoose.models.VisualizerSolution ||
  mongoose.model<IVisualizerSolution>(
    "VisualizerSolution",
    VisualizerSolutionSchema
  );
