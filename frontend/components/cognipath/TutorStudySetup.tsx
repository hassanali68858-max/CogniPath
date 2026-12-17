'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { DEGREES, LANGUAGES } from '@/components/account/fields';
import { Opt, Req } from '@/components/FieldMark';
import Link from 'next/link';
import { CalendarDays, GraduationCap, Loader2, Search, Settings2 } from 'lucide-react';
import { api } from '@/lib/api';
import { tutorApi, type CatalogOptions, type DegreeLevel, type ProgrammeOption, type StudySetup } from '@/lib/cognipath/tutor-api';
import type { StudentProfile } from '@/lib/types';

type Props = { userId: string; onSaved: () => void; onCancel?: () => void };

const input = 'mt-1.5 [display:block] w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100';

/** The three steps a student goes through once: programme and start, finished courses, planned courses. */
export default function TutorStudySetup({ userId, onSaved, onCancel }: Props) {
  const [programmes, setProgrammes] = useState<ProgrammeOption[] | null>(null);
  const [courses, setCourses] = useState<CatalogOptions['courses'] | null>(null);
  const [setup, setSetup] = useState<StudySetup | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const profileOrNull = api.getStudentProfile(userId).catch(() => null);
    Promise.all([tutorApi.studies(userId), profileOrNull])
      .then(async ([s, p]) => {
        setProfile(p);
        const o = await tutorApi.catalogOptions({ level: programmeLevel(p) });
        setProgrammes(o.programmes);
        setSetup(s ?? { programme_id: o.programmes.length === 1 ? o.programmes[0].id : '', study_start: '', completed: [], planned: [] });
      })
      .catch((e: Error) => setError(e.message));
  }, [userId]);

  const programmeId = setup?.programme_id;
  useEffect(() => {
    if (!programmeId) return;
    setCourses(null);
    tutorApi.catalogOptions({ programmeId }).then((o) => setCourses(o.courses), (e: Error) => setError(e.message));
  }, [programmeId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!setup) return;
    setError(null);
    const grad = profile?.studies.expected_graduation; // "YYYY-MM" from Settings
    if (grad && setup.study_start.slice(0, 7) >= grad) {
      setError(`Your study start (${setup.study_start}) is not before your expected graduation (${grad}). Choose an earlier study start, or change your graduation date in Settings.`);
      return;
    }
    setBusy(true);
    try {
      await tutorApi.saveStudies(userId, setup);
      onSaved();
    } catch (err) {
      const msg = (err as Error).message;
      setError(/after study_start/.test(msg)
        ? 'Your expected graduation must be after your study start. Check both dates (graduation is in Settings).'
        : msg);
    } finally {
      setBusy(false);
    }
  }

  const completed = useMemo(() => new Set((setup?.completed ?? []).map((c) => c.code)), [setup]);
  const planned = useMemo(() => new Set(setup?.planned ?? []), [setup]);
  const credits = useMemo(
    () => (courses ?? []).filter((c) => completed.has(c.code)).reduce((sum, c) => sum + c.credits, 0),
    [courses, completed],
  );

  if (!programmes || !setup) {
    return error
      ? <p role="alert" className="mt-4 text-sm text-red-800">Could not load the study setup: {error}</p>
      : <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-blue-500" aria-label="Loading the study setup" />;
  }

  const toggleCompleted = (code: string) =>
    setSetup({
      ...setup,
      completed: completed.has(code) ? setup.completed.filter((c) => c.code !== code) : [...setup.completed, { code }],
      planned: setup.planned.filter((p) => p !== code),
    });
  const togglePlanned = (code: string) =>
    setSetup({ ...setup, planned: planned.has(code) ? setup.planned.filter((p) => p !== code) : [...setup.planned, code] });

  const chooseProgramme = (id: string) => setSetup({ ...setup, programme_id: id, completed: [], planned: [] });
  const ready = !!setup.programme_id && !!setup.study_start;

  return (
    <form onSubmit={save} className="mt-4 space-y-5 text-sm" aria-label="Set up your studies">
      <p className="text-slate-600">
        Fields marked <span className="req-mark">*</span> are required. Three quick steps, once. The Tutor uses them to check your pace, find your next courses and plan study time.
      </p>

      <ProfileSummary profile={profile} />

      <Step n={1} title="Your programme" hint="Which degree you are studying and when you started.">
        <label htmlFor="tutor-programme" className="[display:block] font-medium text-slate-800">Degree programme<Req /></label>
        <select id="tutor-programme" required value={setup.programme_id} onChange={(e) => chooseProgramme(e.target.value)} className={input}>
          <option value="" disabled>Choose your programme</option>
          {programmes.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.total_credits} ECTS)</option>)}
        </select>
        <p className="mt-1.5 text-xs text-slate-500">{programmeHint(programmeLevel(profile), programmes.length)}</p>
        <label htmlFor="tutor-start" className="[display:block] mt-4 font-medium text-slate-800">Study start<Req /></label>
        <input id="tutor-start" type="date" required value={setup.study_start} onChange={(e) => setSetup({ ...setup, study_start: e.target.value })} className={input} />
        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5" />The day you started the programme. It sets the pace you should keep.</p>
      </Step>

      <Step n={2} optional title="Courses you have completed" hint="Tick everything you have already passed." badge={`${completed.size} ticked · ${credits} cr`}>
        <label htmlFor="tutor-credits" className="[display:block] font-medium text-slate-800">Credits so far<Opt /></label>
        <input id="tutor-credits" type="number" min={0} max={1000} step={1} inputMode="numeric" placeholder="e.g. 95"
          value={setup.credits_so_far ?? ''}
          onChange={(e) => setSetup({ ...setup, credits_so_far: e.target.value === '' ? null : Number(e.target.value) })}
          className={input} />
        <p className="mt-1.5 mb-3 text-xs text-slate-500">All the credits you have completed, as Sisu shows them. Credits you cannot tick below, such as electives or transferred studies, then count too.</p>
        {setup.programme_id
          ? <CourseChecklist options={courses} checked={completed} onToggle={toggleCompleted} label="Search completed courses" />
          : <p className="text-xs text-slate-500">Choose your programme first.</p>}
      </Step>

      <Step n={3} optional title="Courses you plan to take" hint="What you want to study next. Courses you finished are hidden here." badge={`${planned.size} ticked`}>
        {setup.programme_id
          ? <CourseChecklist options={courses && courses.filter((c) => !completed.has(c.code))} checked={planned} onToggle={togglePlanned} label="Search planned courses" />
          : <p className="text-xs text-slate-500">Choose your programme first.</p>}
      </Step>

      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-800">Could not save: {error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
        <p className="text-xs text-slate-500">{ready ? 'You can change all of this later.' : 'Choose a programme and a study start to continue.'}</p>
        <div className="flex gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-xl border-0 bg-transparent px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
          )}
          <button type="submit" disabled={busy || !ready} className="inline-flex items-center gap-2 rounded-xl border-0 bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <GraduationCap className="h-4 w-4" />} Save my studies
          </button>
        </div>
      </div>
    </form>
  );
}

function Step({ n, title, hint, badge, optional, children }: { n: number; title: string; hint: string; badge?: string; optional?: boolean; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-900/5">
      <div className="flex items-start gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">{n}</span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-900">{title}{optional && <Opt />}</h3>
            {badge && <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">{badge}</span>}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
          <div className="mt-3">{children}</div>
        </div>
      </div>
    </section>
  );
}

const LANGUAGE_NAME = new Map(LANGUAGES);
const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
// "en" -> "English". Codes that are not in the settings list are spelled out by the browser, so none is left as a bare code.
const languageName = (code: string) => {
  const key = code.toLowerCase();
  const known = LANGUAGE_NAME.get(key);
  if (known) return known;
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(key) ?? capitalise(code);
  } catch {
    return capitalise(code);
  }
};
// "master" -> "Master · Postgraduate studies" (the same words as the degree list in Settings)
const degreeName = (level: string) => {
  const d = DEGREES.find(([value]) => value === level);
  return d ? `${d[1]} · ${d[2]}` : capitalise(level);
};
// "2027-07" -> "July 2027"; "2027-07-15" -> "15 July 2027"
const monthYear = (value: string) => {
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value);
  if (!m) return value;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1));
  return date.toLocaleDateString('en-GB', m[3] ? { day: 'numeric', month: 'long', year: 'numeric' } : { month: 'long', year: 'numeric' });
};

/** What the Tutor already knows from the shared profile, so the student sees it and can change it in Settings. */
function ProfileSummary({ profile }: { profile: StudentProfile | null }) {
  const courses = profile?.studies.current_courses ?? [];
  const langs = profile?.languages ?? [];
  const interests = profile?.interests ?? [];
  const grad = profile?.studies.expected_graduation;
  return (
    <div className="rounded-2xl bg-blue-50/60 p-4 ring-1 ring-blue-900/10">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-slate-900">Already known from your profile</p>
        <Link href="/settings" style={{ color: 'var(--link)' }} className="inline-flex items-center gap-1 text-xs font-medium hover:underline"><Settings2 className="h-3.5 w-3.5" />Change in Settings</Link>
      </div>
      {!profile ? (
        <p className="mt-2 text-xs text-slate-500">Loading your profile…</p>
      ) : (
        <dl className="mt-2 space-y-1.5 text-xs text-slate-700">
          <Row label="Degree level" value={profile.studies.degree_level ? degreeName(profile.studies.degree_level) : 'Not set'} />
          <Row label="Expected graduation" value={grad ? monthYear(grad) : 'Not set'} />
          <Row label="Languages" value={langs.length ? langs.map(languageName).join(', ') : 'Not set'} />
          <Row label="Interests" value={interests.length ? interests.map(capitalise).join(', ') : 'Not set'} />
          <Row label="Current courses" value={courses.length ? courses.join(', ') : 'None added yet'} />
        </dl>
      )}
    </div>
  );
}

/** The programme level to list; doctoral and other students see every programme. */
function programmeLevel(profile: StudentProfile | null): DegreeLevel | null {
  const level = profile?.studies.degree_level;
  return level === 'bachelor' || level === 'master' ? level : null;
}

function programmeHint(level: DegreeLevel | null, count: number): string {
  if (!level) return `${count} programmes. Set your degree level in Settings to see only bachelor's or master's programmes.`;
  return `${count} ${level}'s programmes, because your profile says you study for a ${level}'s degree.`;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="w-36 shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 font-medium text-slate-800">{value}</dd>
    </div>
  );
}

type ChecklistProps = { options: CatalogOptions['courses'] | null; checked: Set<string>; onToggle: (code: string) => void; label: string };

function CourseChecklist({ options, checked, onToggle, label }: ChecklistProps) {
  const [query, setQuery] = useState('');
  if (!options) {
    return <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin text-blue-500" />Loading the programme&apos;s courses…</p>;
  }
  const shown = options.filter((c) => c.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${options.length} courses by name or code`} aria-label={label}
          style={{ paddingLeft: '2.5rem' }} /* inline, because the global "input" padding would otherwise win and put the text under the icon */
          className="[display:block] w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100" />
      </div>
      <ul className="mt-2 max-h-52 list-none space-y-0.5 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5">
        {shown.length === 0 && <li className="px-2 py-3 text-center text-xs text-slate-500">{options.length === 0 ? 'No courses to choose from.' : 'No course matches your search.'}</li>}
        {shown.map((c) => {
          const on = checked.has(c.code);
          return (
            <li key={c.code}>
              <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-slate-700 hover:bg-slate-50 ${on ? 'bg-blue-50' : ''}`}>
                <input type="checkbox" checked={on} onChange={() => onToggle(c.code)} className="h-4 w-4 accent-blue-600" />
                <span className="min-w-0 flex-1">{c.label}</span>
                <span className="shrink-0 text-xs text-slate-500">{c.credits} cr</span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
