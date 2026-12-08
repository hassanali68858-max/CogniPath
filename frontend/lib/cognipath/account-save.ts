// Saves everything the student entered in one go.

import { api } from '@/lib/api';
import type { BusyBlock, StudentProfile } from '@/lib/types';

/**
 * 1. the shared profile (this also copies hours and days off into the Planner's profile),
 * 2. the lectures and shifts, which only the Planner uses, on top of that Planner profile.
 */
export async function saveStudent(profile: StudentProfile, blocks: BusyBlock[]): Promise<StudentProfile> {
  const saved = await api.putStudentProfile(profile);
  const planner = await api.getProfile(profile.user_id);
  await api.putProfile({ ...planner, busy_blocks: blocks });
  return saved;
}

/** The student's current lectures and shifts (none yet for a new student). */
export const loadBlocks = (userId: string): Promise<BusyBlock[]> =>
  api.getProfile(userId).then(
    (p) => p.busy_blocks,
    () => [],
  );
