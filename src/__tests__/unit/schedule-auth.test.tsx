import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import Cookies from 'js-cookie';
import React, { type ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ScheduleProvider, useSchedule } from '@/context/ScheduleContext';
import type { ApiCourseRow } from '@/services/api';

function makeJwt(payload: Record<string, unknown>): string {
  const b64u = (v: unknown) =>
    btoa(JSON.stringify(v)).replace(/=+$/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u(payload)}.sig`;
}

const sampleCourseRow: ApiCourseRow = {
  cid: 42,
  courseName: 'CSARCH1',
  section: 'S11',
  remarks: 'Lab included',
  modality: 'Hybrid',
  term: 'Term 1',
  campus: 'Manila',
  status: { eid: 7, enrollCap: 35, enrolled: 28 },
  timeslots: [
    { tid: 101, day: 'M', time: '09:15-10:45', room: 'G201', instructor: 'Prof. Dela Cruz' },
  ],
};

function wrapper({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ScheduleProvider>{children}</ScheduleProvider>
    </AuthProvider>
  );
}

describe('AuthContext & ScheduleContext persistence', () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const pastExp = Math.floor(Date.now() / 1000) - 60;

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    Cookies.remove('token');
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Cookies.remove('token');
    localStorage.clear();
  });

  it('clears stale user and cached courses when token cookie is missing or expired', async () => {
    localStorage.setItem('user', JSON.stringify({ dbId: 9, email: 'a@dlsu.edu.ph', name: 'A', picture: '' }));
    localStorage.setItem('schedule:selectedCourses', JSON.stringify([{ id: '42' }]));

    const { result } = renderHook(() => ({ auth: useAuth(), schedule: useSchedule() }), { wrapper });
    await waitFor(() => expect(result.current.auth.loading).toBe(false));
    expect(result.current.auth.user).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(localStorage.getItem('schedule:selectedCourses')).toBeNull();

    // Expired JWT cookie must also be rejected on rehydration.
    Cookies.set('token', makeJwt({ uid: 9, email: 'a@dlsu.edu.ph', exp: pastExp }));
    localStorage.setItem('user', JSON.stringify({ dbId: 9, email: 'a@dlsu.edu.ph', name: 'A', picture: '' }));
    localStorage.setItem('schedule:selectedCourses', JSON.stringify([{ id: '42' }]));

    const { result: res2 } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(res2.current.loading).toBe(false));
    expect(res2.current.user).toBeNull();
    expect(Cookies.get('token')).toBeUndefined();
    expect(localStorage.getItem('schedule:selectedCourses')).toBeNull();
  });

  it('hydrates saved courses from API v2 on authenticated reload and persists add/remove', async () => {
    Cookies.set('token', makeJwt({ uid: 9, email: 'student@dlsu.edu.ph', exp: futureExp }));
    localStorage.setItem(
      'user',
      JSON.stringify({ dbId: 9, email: 'student@dlsu.edu.ph', name: 'Student', picture: '' }),
    );

    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (url, init) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      if (u.endsWith('/users/9/courses') && method === 'GET') {
        return new Response(JSON.stringify([sampleCourseRow]), { status: 200 });
      }
      if (u.endsWith('/users/9/courses') && method === 'POST') {
        return new Response(JSON.stringify({ message: 'Course saved successfully.' }), { status: 201 });
      }
      if (u.endsWith('/users/9/courses/99') && method === 'DELETE') {
        return new Response(JSON.stringify({ message: 'Course removed from saved courses.' }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'Unexpected' }), { status: 500 });
    });

    const { result } = renderHook(() => useSchedule(), { wrapper });
    await waitFor(() => expect(result.current.selectedCourses).toHaveLength(1));
    expect(result.current.selectedCourses[0].code).toBe('CSARCH1');

    // Add persists to backend before updating local state.
    await act(async () => {
      await result.current.addCourse({
        id: '99',
        classNumber: '99',
        code: 'CCPROG1',
        section: 'S12',
        professor: 'Prof. Santos',
        modality: 'Hybrid',
        remarks: '',
        enrolled: 10,
        capacity: 30,
        meetings: [{ day: 'Tuesday', start: '11:00', end: '12:30', room: 'G301' }],
      });
    });
    expect(result.current.selectedCourses.map((c) => c.id)).toEqual(['42', '99']);

    // Remove persists to backend before updating local state.
    await act(async () => {
      await result.current.removeCourse('99');
    });
    expect(result.current.selectedCourses.map((c) => c.id)).toEqual(['42']);
  });

  it('does not mutate local schedule state when backend rejects add or remove', async () => {
    Cookies.set('token', makeJwt({ uid: 9, email: 'student@dlsu.edu.ph', exp: futureExp }));
    localStorage.setItem(
      'user',
      JSON.stringify({ dbId: 9, email: 'student@dlsu.edu.ph', name: 'Student', picture: '' }),
    );

    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async (url, init) => {
      const u = String(url);
      const method = init?.method ?? 'GET';
      if (u.endsWith('/users/9/courses') && method === 'GET') {
        return new Response(JSON.stringify([sampleCourseRow]), { status: 200 });
      }
      if (method === 'POST') {
        return new Response(JSON.stringify({ message: 'Schedule conflict' }), { status: 409 });
      }
      if (method === 'DELETE') {
        return new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 });
      }
      return new Response(JSON.stringify({ message: 'Unexpected' }), { status: 500 });
    });

    const { result } = renderHook(() => useSchedule(), { wrapper });
    await waitFor(() => expect(result.current.selectedCourses).toHaveLength(1));

    await act(async () => {
      await expect(
        result.current.addCourse({
          id: '77',
          classNumber: '77',
          code: 'CCPROG2',
          section: 'S13',
          professor: 'Prof. Reyes',
          modality: 'Hybrid',
          remarks: '',
          enrolled: 10,
          capacity: 30,
          meetings: [{ day: 'Monday', start: '09:15', end: '10:45', room: 'G202' }],
        }),
      ).rejects.toThrow('Schedule conflict');
    });
    expect(result.current.selectedCourses.map((c) => c.id)).toEqual(['42']);

    await act(async () => {
      await expect(result.current.removeCourse('42')).rejects.toThrow('Unauthorized');
    });
    expect(result.current.selectedCourses.map((c) => c.id)).toEqual(['42']);
  });
});
