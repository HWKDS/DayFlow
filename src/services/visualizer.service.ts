import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { createAppError, isValidObjectId } from "@/lib/api";
import { DSAProblem, type IDSAProblem } from "@/lib/models/DSAProblem";
import {
  VisualizerSolution,
  type IVisualizerSolution,
  type VisualizerLanguage,
} from "@/lib/models/VisualizerSolution";

export interface VisualizerSolutionDTO {
  id: string;
  problemId: string;
  problemSlug: string;
  title: string;
  language: VisualizerLanguage;
  code: string;
  customInput: string;
  notes: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export function serializeVisualizerSolution(
  doc: IVisualizerSolution
): VisualizerSolutionDTO {
  return {
    id: doc._id.toString(),
    problemId: doc.problemId.toString(),
    problemSlug: doc.problemSlug,
    title: doc.title,
    language: doc.language,
    code: doc.code,
    customInput: doc.customInput || "",
    notes: doc.notes || "",
    isDefault: Boolean(doc.isDefault),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function listVisualizerSolutions(
  userId: string,
  filters?: { problemId?: string; problemSlug?: string }
): Promise<VisualizerSolutionDTO[]> {
  await connectDB();
  const query: Record<string, unknown> = { userId };

  if (filters?.problemId) {
    if (!isValidObjectId(filters.problemId)) {
      throw createAppError("Invalid problem ID", 400);
    }
    query.problemId = filters.problemId;
  }
  if (filters?.problemSlug) {
    query.problemSlug = filters.problemSlug.trim().toLowerCase();
  }

  const docs = await VisualizerSolution.find(query)
    .sort({ isDefault: -1, updatedAt: -1 })
    .lean<IVisualizerSolution[]>();

  return docs.map(serializeVisualizerSolution);
}

export async function getVisualizerSolutionById(
  userId: string,
  id: string
): Promise<VisualizerSolutionDTO> {
  if (!isValidObjectId(id)) {
    throw createAppError("Invalid solution ID", 400);
  }
  await connectDB();
  const doc = await VisualizerSolution.findOne({
    _id: id,
    userId,
  }).lean<IVisualizerSolution | null>();

  if (!doc) {
    throw createAppError("Solution not found", 404);
  }
  return serializeVisualizerSolution(doc);
}

export async function createVisualizerSolution(
  userId: string,
  input: {
    problemId: string;
    title: string;
    language: VisualizerLanguage;
    code: string;
    customInput?: string;
    notes?: string;
    isDefault?: boolean;
  }
): Promise<VisualizerSolutionDTO> {
  if (!isValidObjectId(input.problemId)) {
    throw createAppError("Invalid problem ID", 400);
  }
  await connectDB();

  const problem = await DSAProblem.findById(input.problemId).lean<IDSAProblem | null>();
  if (!problem) {
    throw createAppError("NeetCode problem not found", 404);
  }

  if (input.isDefault) {
    await VisualizerSolution.updateMany(
      { userId, problemId: problem._id },
      { $set: { isDefault: false } }
    );
  }

  const doc = await VisualizerSolution.create({
    userId: new mongoose.Types.ObjectId(userId),
    problemId: problem._id,
    problemSlug: problem.slug,
    title: input.title,
    language: input.language,
    code: input.code,
    customInput: input.customInput ?? "",
    notes: input.notes ?? "",
    isDefault: Boolean(input.isDefault),
  });

  return serializeVisualizerSolution(doc);
}

export async function updateVisualizerSolution(
  userId: string,
  id: string,
  input: Partial<{
    title: string;
    language: VisualizerLanguage;
    code: string;
    customInput: string;
    notes: string;
    isDefault: boolean;
  }>
): Promise<VisualizerSolutionDTO> {
  if (!isValidObjectId(id)) {
    throw createAppError("Invalid solution ID", 400);
  }
  await connectDB();

  const doc = await VisualizerSolution.findOne({ _id: id, userId });
  if (!doc) {
    throw createAppError("Solution not found", 404);
  }

  if (input.isDefault) {
    await VisualizerSolution.updateMany(
      { userId, problemId: doc.problemId, _id: { $ne: doc._id } },
      { $set: { isDefault: false } }
    );
  }

  if (input.title !== undefined) doc.title = input.title;
  if (input.language !== undefined) doc.language = input.language;
  if (input.code !== undefined) doc.code = input.code;
  if (input.customInput !== undefined) doc.customInput = input.customInput;
  if (input.notes !== undefined) doc.notes = input.notes;
  if (input.isDefault !== undefined) doc.isDefault = input.isDefault;

  await doc.save();
  return serializeVisualizerSolution(doc);
}

export async function deleteVisualizerSolution(
  userId: string,
  id: string
): Promise<void> {
  if (!isValidObjectId(id)) {
    throw createAppError("Invalid solution ID", 400);
  }
  await connectDB();

  const deleted = await VisualizerSolution.findOneAndDelete({
    _id: id,
    userId,
  });
  if (!deleted) {
    throw createAppError("Solution not found", 404);
  }
}
