import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearTestDB,
  connectTestDB,
  createTestUser,
  disconnectTestDB,
} from "./setup";
import {
  addLessonToCourse,
  createCourse,
  getCourseById,
  updateLesson,
} from "@/services/course.service";

describe("Course & Lesson Service", () => {
  let userId: string;

  beforeAll(async () => {
    await connectTestDB();
  });

  afterAll(async () => {
    await disconnectTestDB();
  });

  beforeEach(async () => {
    await clearTestDB();
    userId = await createTestUser();
  });

  it("creates courses with modules and lessons and recalculates progress accurately", async () => {
    const course = await createCourse(userId, {
      title: "Complete Web Development Bootcamp",
      platform: "Udemy",
      priority: "high",
      status: "active",
      initialModules: ["HTML & CSS", "React"],
    });
    expect(course.modules).toHaveLength(2);

    const modId = course.modules[1].id;
    const l1 = await addLessonToCourse(userId, course.id, {
      moduleId: modId,
      title: "Watch lecture 12: React hooks",
      estimatedMinutes: 30,
    });
    const l2 = await addLessonToCourse(userId, course.id, {
      moduleId: modId,
      title: "Practice useEffect",
      estimatedMinutes: 45,
    });

    await updateLesson(userId, l1.id, { completed: true });
    let fresh = await getCourseById(userId, course.id);
    expect(fresh.totalLessons).toBe(2);
    expect(fresh.completedLessons).toBe(1);
    expect(fresh.percentage).toBe(50);
    expect(fresh.status).toBe("active");

    await updateLesson(userId, l2.id, { completed: true });
    fresh = await getCourseById(userId, course.id);
    expect(fresh.completedLessons).toBe(2);
    expect(fresh.percentage).toBe(100);
    expect(fresh.status).toBe("completed");

    // Reopen lesson flips course back to active
    await updateLesson(userId, l1.id, { completed: false });
    fresh = await getCourseById(userId, course.id);
    expect(fresh.completedLessons).toBe(1);
    expect(fresh.status).toBe("active");
  });
});
