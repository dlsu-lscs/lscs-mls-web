import Cookies from 'js-cookie';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return Cookies.get('token') ?? null;
}

function authHeaders(): Record<string, string> {
  const token = getToken();
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...authHeaders(), ...((init?.headers as Record<string, string>) ?? {}) },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error ?? body.message ?? `HTTP ${res.status}`);
  }

  return res.json() as Promise<T>;
}

interface AuthResponse {
  jwtString: string;
  user: {
    id: number;
    email?: string;
    givenName?: string;
    familyName?: string;
    userId: string;
    pictureUrl?: string;
  };
}

export async function loginWithGoogle(accessToken: string): Promise<string> {
  const res = await apiFetch<AuthResponse>('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ token: accessToken }),
  });
  return res.jwtString;
}

export interface ApiTimeslot {
  tid: number;
  day: string;
  time: string;
  room: string | null;
  instructor: string | null;
}

export interface ApiCourseStatus {
  eid: number;
  enrollCap: number | null;
  enrolled: number | null;
}

export interface ApiCourseRow {
  cid: number;
  courseName: string;
  section: string;
  remarks: string | null;
  modality: string | null;
  term: string | null;
  campus: string | null;
  status: ApiCourseStatus | null;
  timeslots: ApiTimeslot[];
}

export async function getCoursesByName(courseName: string): Promise<ApiCourseRow[]> {
  return apiFetch<ApiCourseRow[]>(`/courses/search/${encodeURIComponent(courseName.toUpperCase())}`);
}

export async function triggerCourseFetch(
  campus: number,
  part: number,
  term: number,
  course = '',
): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/courses/fetch', {
    method: 'POST',
    body: JSON.stringify({ campus, part, term, course }),
  });
}

export interface ApiSelectedCourse {
  courseId: number;
  courseName: string;
  section: string;
  modality: string | null;
  enrollCap?: number | null;
  enrolled?: number | null;
  timeslots: ApiTimeslot[];
}

export async function fetchSelectedCourseRows(uid: number): Promise<ApiCourseRow[]> {
  return apiFetch<ApiCourseRow[]>(`/users/${uid}/courses`);
}

export async function getUserSelectedCourses(uid: number): Promise<ApiSelectedCourse[]> {
  const rows = await fetchSelectedCourseRows(uid);
  return rows.map((row) => ({
    courseId: row.cid,
    courseName: row.courseName,
    section: row.section,
    modality: row.modality,
    enrollCap: row.status?.enrollCap ?? null,
    enrolled: row.status?.enrolled ?? null,
    timeslots: row.timeslots ?? [],
  }));
}

export async function addSelectedCourse(uid: number, courseId: number): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/users/${uid}/courses`, {
    method: 'POST',
    body: JSON.stringify({ courseId }),
  });
}

export async function removeSelectedCourse(uid: number, courseId: number): Promise<{ message: string }> {
  return apiFetch<{ message: string }>(`/users/${uid}/courses/${courseId}`, { method: 'DELETE' });
}

export interface ApiCampus {
  campusNo: number;
  name: string;
}

export interface ApiTerm {
  sessionId: number;
  name: string;
}

export async function getCampuses(): Promise<ApiCampus[]> {
  const names = await apiFetch<string[]>('/courses/campuses');
  return names.map((name, idx) => ({ campusNo: idx + 1, name }));
}

export async function getTerms(): Promise<ApiTerm[]> {
  const names = await apiFetch<string[]>('/courses/terms');
  return names.map((name, idx) => ({ sessionId: idx + 1, name }));
}

export async function getCourseList(): Promise<string[]> {
  return apiFetch<string[]>('/courses/list');
}
