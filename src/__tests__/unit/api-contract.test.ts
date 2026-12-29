import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Cookies from 'js-cookie';
import {
  addSelectedCourse,
  getCampuses,
  getCourseList,
  getCoursesByName,
  getTerms,
  getUserSelectedCourses,
  removeSelectedCourse,
  type ApiCourseRow,
} from '@/services/api';
import { mapApiCourses } from '@/lib/api-mapper';

const sampleRow: ApiCourseRow = {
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

describe('api-v2 frontend contract', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    Cookies.remove('token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Cookies.remove('token');
  });

  it('maps api-v2 CourseInformation DTO (cid/tid/eid/remarks) cleanly', () => {
    const mapped = mapApiCourses([sampleRow]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0]).toMatchObject({
      id: '42',
      classNumber: '42',
      code: 'CSARCH1',
      section: 'S11',
      professor: 'Prof. Dela Cruz',
      remarks: 'Lab included',
      enrolled: 28,
      capacity: 35,
      meetings: [{ day: 'Monday', start: '09:15', end: '10:45', room: 'G201' }],
    });
  });

  it('handles null enrollment status gracefully', () => {
    const mapped = mapApiCourses([{ ...sampleRow, status: null, remarks: null }]);
    expect(mapped[0].enrolled).toBe(0);
    expect(mapped[0].capacity).toBe(0);
    expect(mapped[0].remarks).toBe('Hybrid');
  });

  it('sends Bearer token from cookie to POST /users/:id/courses and DELETE /users/:uid/courses/:cid', async () => {
    Cookies.set('token', 'test-jwt-123');
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ message: 'ok' }), { status: 200 }));

    await addSelectedCourse(9, 42);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/users\/9\/courses$/),
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ courseId: 42 }),
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-123',
        }),
      }),
    );

    await removeSelectedCourse(9, 42);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringMatching(/\/users\/9\/courses\/42$/),
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-123',
        }),
      }),
    );
  });

  it('uses api-v2 course metadata routes (/courses/campuses, /courses/terms, /courses/list)', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify(['Manila']), { status: 200 }));

    expect(await getCampuses()).toEqual([{ campusNo: 1, name: 'Manila' }]);
    expect(await getTerms()).toEqual([{ sessionId: 1, name: 'Manila' }]);
    expect(await getCourseList()).toEqual(['Manila']);

    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toMatch(/\/courses\/campuses$/);
    expect(urls[1]).toMatch(/\/courses\/terms$/);
    expect(urls[2]).toMatch(/\/courses\/list$/);
  });

  it('encodes course name searches and maps getUserSelectedCourses cid field', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockImplementation(async () => new Response(JSON.stringify([sampleRow]), { status: 200 }));

    const found = await getCoursesByName('csarch 1');
    expect(found[0].cid).toBe(42);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/courses\/search\/CSARCH%201$/);

    const saved = await getUserSelectedCourses(9);
    expect(saved[0].courseId).toBe(42);
    expect(saved[0].enrollCap).toBe(35);
    expect(saved[0].enrolled).toBe(28);
  });

  it('surfaces backend error message on 403 rejection', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: 'Only verified @dlsu.edu.ph accounts are allowed.' }), {
        status: 403,
      }),
    );
    await expect(getCoursesByName('CSARCH1')).rejects.toThrow(
      'Only verified @dlsu.edu.ph accounts are allowed.',
    );
  });
});
