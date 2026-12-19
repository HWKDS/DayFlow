import mongoose, { Schema, type Document, type Model } from "mongoose";
import {
  COURSE_PLATFORMS,
  COURSE_STATUSES,
  PRIORITIES,
  type CoursePlatform,
  type CourseStatus,
  type Priority,
} from "@/lib/constants";

export interface ICourseModule {
  _id: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  order: number;
}

export interface ICourse extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  platform: CoursePlatform;
  url?: string;
  instructor?: string;
  description?: string;
  thumbnailUrl?: string;
  totalDurationSeconds?: number;
  priority: Priority;
  status: CourseStatus;
  modules: ICourseModule[];
  totalLessons: number;
  completedLessons: number;
  createdAt: Date;
  updatedAt: Date;
}

const CourseModuleSchema = new Schema<ICourseModule>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    order: {
      type: Number,
      default: 0,
    },
  },
  { _id: true }
);

const CourseSchema = new Schema<ICourse>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    platform: {
      type: String,
      enum: COURSE_PLATFORMS,
      default: "Udemy",
    },
    url: {
      type: String,
      trim: true,
      default: "",
    },
    instructor: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
    },
    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 2000,
    },
    thumbnailUrl: {
      type: String,
      trim: true,
      default: "",
    },
    totalDurationSeconds: {
      type: Number,
      default: 0,
      min: 0,
    },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: "medium",
    },
    status: {
      type: String,
      enum: COURSE_STATUSES,
      default: "active",
    },
    modules: {
      type: [CourseModuleSchema],
      default: [],
    },
    totalLessons: {
      type: Number,
      default: 0,
      min: 0,
    },
    completedLessons: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

CourseSchema.index({ userId: 1, status: 1 });

export const Course: Model<ICourse> =
  mongoose.models.Course || mongoose.model<ICourse>("Course", CourseSchema);
