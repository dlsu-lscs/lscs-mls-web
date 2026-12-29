"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";
import { mapApiCourses } from "@/lib/api-mapper";
import { Course, TERM_OPTIONS } from "@/lib/schedule-data";
import {
  addSelectedCourse,
  fetchSelectedCourseRows,
  removeSelectedCourse,
} from "@/services/api";

type ScheduleContextType = {
  selectedTerm: string;
  campusNo: number | null;
  sessionId: number | null;
  selectedCourses: Course[];
  scheduleError: string | null;
  setSelectedTerm: (term: string) => void;
  setCampusNo: (n: number | null) => void;
  setSessionId: (n: number | null) => void;
  addCourse: (course: Course) => Promise<void>;
  removeCourse: (courseId: string) => Promise<void>;
  hasCourse: (courseId: string) => boolean;
};

const TERM_STORAGE_KEY = "schedule:selectedTerm";
const CAMPUS_NO_STORAGE_KEY = "schedule:campusNo";
const COURSES_STORAGE_KEY = "schedule:selectedCourses";

const ScheduleContext = createContext<ScheduleContextType>({
  selectedTerm: TERM_OPTIONS[0],
  campusNo: null,
  sessionId: null,
  selectedCourses: [],
  scheduleError: null,
  setSelectedTerm: () => {},
  setCampusNo: () => {},
  setSessionId: () => {},
  addCourse: async () => {},
  removeCourse: async () => {},
  hasCourse: () => false,
});

export function ScheduleProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [selectedTerm, setSelectedTermState] = useState(TERM_OPTIONS[0]);
  const [campusNo, setCampusNoState] = useState<number | null>(null);
  const [sessionId, setSessionIdState] = useState<number | null>(null);
  const [selectedCourses, setSelectedCourses] = useState<Course[]>([]);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  // Restore non-sensitive UI filter preferences only.
  useEffect(() => {
    try {
      const storedTerm = localStorage.getItem(TERM_STORAGE_KEY);
      const storedCampusNo = localStorage.getItem(CAMPUS_NO_STORAGE_KEY);

      if (storedTerm) setSelectedTermState(storedTerm);
      if (storedCampusNo !== null) setCampusNoState(Number(storedCampusNo));
    } catch {
      localStorage.removeItem(TERM_STORAGE_KEY);
      localStorage.removeItem(CAMPUS_NO_STORAGE_KEY);
    }
  }, []);

  // Hydrate selected courses from api-v2 for the authenticated user; clear on logout/switch.
  useEffect(() => {
    if (authLoading) return;

    const uid = user?.dbId ?? null;
    if (uid === null) {
      setSelectedCourses([]);
      setScheduleError(null);
      localStorage.removeItem(COURSES_STORAGE_KEY);
      return;
    }

    let cancelled = false;
    setSelectedCourses([]);
    setScheduleError(null);
    localStorage.removeItem(COURSES_STORAGE_KEY);

    fetchSelectedCourseRows(uid)
      .then((rows) => {
        if (cancelled) return;
        setSelectedCourses(mapApiCourses(rows));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setScheduleError(
          err instanceof Error ? err.message : "Failed to load saved courses.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, user?.dbId]);

  const setSelectedTerm = useCallback((term: string) => {
    setSelectedTermState(term);
    localStorage.setItem(TERM_STORAGE_KEY, term);
  }, []);

  const setCampusNo = useCallback((n: number | null) => {
    setCampusNoState(n);
    if (n !== null) localStorage.setItem(CAMPUS_NO_STORAGE_KEY, String(n));
    else localStorage.removeItem(CAMPUS_NO_STORAGE_KEY);
  }, []);

  const setSessionId = useCallback((n: number | null) => {
    setSessionIdState(n);
  }, []);

  const addCourse = useCallback(
    async (course: Course) => {
      const uid = user?.dbId ?? null;
      if (uid === null) {
        throw new Error("Please sign in to save courses.");
      }

      const courseId = Number(course.id);
      if (!Number.isInteger(courseId) || courseId <= 0) {
        throw new Error("Invalid course ID.");
      }

      setScheduleError(null);
      try {
        await addSelectedCourse(uid, courseId);
        setSelectedCourses((currentCourses) => {
          if (currentCourses.some((c) => c.id === course.id)) return currentCourses;
          return [...currentCourses, course];
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to save course.";
        setScheduleError(message);
        throw err;
      }
    },
    [user?.dbId],
  );

  const removeCourse = useCallback(
    async (courseId: string) => {
      const uid = user?.dbId ?? null;
      if (uid === null) {
        throw new Error("Please sign in to manage courses.");
      }

      const numericCourseId = Number(courseId);
      if (!Number.isInteger(numericCourseId) || numericCourseId <= 0) {
        throw new Error("Invalid course ID.");
      }

      setScheduleError(null);
      try {
        await removeSelectedCourse(uid, numericCourseId);
        setSelectedCourses((currentCourses) =>
          currentCourses.filter((c) => c.id !== courseId),
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to remove course.";
        setScheduleError(message);
        throw err;
      }
    },
    [user?.dbId],
  );

  const hasCourse = useCallback(
    (courseId: string) => selectedCourses.some((c) => c.id === courseId),
    [selectedCourses],
  );

  const value = useMemo(
    () => ({
      selectedTerm,
      campusNo,
      sessionId,
      selectedCourses,
      scheduleError,
      setSelectedTerm,
      setCampusNo,
      setSessionId,
      addCourse,
      removeCourse,
      hasCourse,
    }),
    [
      selectedTerm,
      campusNo,
      sessionId,
      selectedCourses,
      scheduleError,
      setSelectedTerm,
      setCampusNo,
      setSessionId,
      addCourse,
      removeCourse,
      hasCourse,
    ],
  );

  return <ScheduleContext.Provider value={value}>{children}</ScheduleContext.Provider>;
}

export function useSchedule() {
  return useContext(ScheduleContext);
}
