import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface IDailyPlanAssignment {
  problemId: mongoose.Types.ObjectId;
  source: "auto" | "carryover" | "manual";
  assignedDate: string; // original YYYY-MM-DD when assigned
}

export interface IDailyPlan extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD in user timezone
  activeTopic: string;
  targetCount: number;
  dsaAssignments: IDailyPlanAssignment[];
  lessonIds: mongoose.Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const DailyPlanAssignmentSchema = new Schema<IDailyPlanAssignment>(
  {
    problemId: {
      type: Schema.Types.ObjectId,
      ref: "DSAProblem",
      required: true,
    },
    source: {
      type: String,
      enum: ["auto", "carryover", "manual"],
      default: "auto",
    },
    assignedDate: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const DailyPlanSchema = new Schema<IDailyPlan>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    date: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    activeTopic: {
      type: String,
      default: "",
      trim: true,
    },
    targetCount: {
      type: Number,
      default: 2,
      min: 1,
      max: 15,
    },
    dsaAssignments: {
      type: [DailyPlanAssignmentSchema],
      default: [],
    },
    lessonIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "CourseLesson" }],
      default: [],
    },
  },
  { timestamps: true }
);

// Prevent duplicate daily plans for the same user & date at the database level
DailyPlanSchema.index({ userId: 1, date: 1 }, { unique: true });

export const DailyPlan: Model<IDailyPlan> =
  mongoose.models.DailyPlan ||
  mongoose.model<IDailyPlan>("DailyPlan", DailyPlanSchema);
