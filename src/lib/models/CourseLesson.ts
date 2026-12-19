import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICourseLesson extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  courseId: mongoose.Types.ObjectId;
  moduleId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  resourceUrl?: string;
  estimatedMinutes?: number;
  durationSeconds?: number;
  order: number;
  completed: boolean;
  completedDate?: string; // YYYY-MM-DD
  completedAt?: Date;
  scheduledDate?: string; // YYYY-MM-DD when added to daily checklist
  createdAt: Date;
  updatedAt: Date;
}

const CourseLessonSchema = new Schema<ICourseLesson>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    courseId: {
      type: Schema.Types.ObjectId,
      ref: "Course",
      required: true,
    },
    moduleId: {
      type: Schema.Types.ObjectId,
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
      maxlength: 2000,
    },
    resourceUrl: {
      type: String,
      trim: true,
      default: "",
    },
    estimatedMinutes: {
      type: Number,
      min: 1,
      max: 1440,
      default: 20,
    },
    durationSeconds: {
      type: Number,
      min: 0,
    },
    order: {
      type: Number,
      default: 0,
    },
    completed: {
      type: Boolean,
      default: false,
    },
    completedDate: {
      type: String,
      trim: true,
    },
    completedAt: {
      type: Date,
    },
    scheduledDate: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

CourseLessonSchema.index({ userId: 1, courseId: 1, moduleId: 1, order: 1 });
CourseLessonSchema.index({ userId: 1, scheduledDate: 1 });
CourseLessonSchema.index({ userId: 1, completedDate: 1 });

export const CourseLesson: Model<ICourseLesson> =
  mongoose.models.CourseLesson ||
  mongoose.model<ICourseLesson>("CourseLesson", CourseLessonSchema);
