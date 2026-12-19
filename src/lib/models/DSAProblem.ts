import mongoose, { Schema, type Document, type Model } from "mongoose";
import { DIFFICULTIES, type Difficulty } from "@/lib/constants";

export interface IDSAProblem extends Document {
  _id: mongoose.Types.ObjectId;
  slug: string;
  title: string;
  topic: string;
  topicOrder: number;
  problemOrder: number;
  globalOrder: number;
  difficulty: Difficulty;
  leetcodeUrl: string;
  neetcodeUrl?: string;
  source: string;
  createdAt: Date;
  updatedAt: Date;
}

const DSAProblemSchema = new Schema<IDSAProblem>(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    topic: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    topicOrder: {
      type: Number,
      required: true,
      min: 1,
    },
    problemOrder: {
      type: Number,
      required: true,
      min: 1,
    },
    globalOrder: {
      type: Number,
      required: true,
      min: 1,
    },
    difficulty: {
      type: String,
      enum: DIFFICULTIES,
      required: true,
    },
    leetcodeUrl: {
      type: String,
      required: true,
      trim: true,
    },
    neetcodeUrl: {
      type: String,
      trim: true,
      default: "",
    },
    source: {
      type: String,
      default: "neetcode150",
      trim: true,
    },
  },
  { timestamps: true }
);

DSAProblemSchema.index({ topicOrder: 1, problemOrder: 1 });
DSAProblemSchema.index({ globalOrder: 1 });

export const DSAProblem: Model<IDSAProblem> =
  mongoose.models.DSAProblem ||
  mongoose.model<IDSAProblem>("DSAProblem", DSAProblemSchema);
