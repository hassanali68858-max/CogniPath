'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import { tutorApi, type CatalogOptions, type StudySetup } from '@/lib/cognipath/tutor-api';

type Props = { userId: string; onSaved: () => void; onCancel?: () => void };

export default function TutorStudySetup({ userId, onSaved, onCancel }: Props) {
  const [options, setOptions] = useState<CatalogOptions | null>(null);
  const [setup, setSetup] = useState<StudySetup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([tutorApi.catalogOptions(), tutorApi.studies(userId)]).then(
      ([o, s]) => {
        setOptions(o);
        setSetup(s ?? { programme_id: o.programmes[0]?.id ?? '', study_start: '', completed: [], planned: [] });
      },
      (e: Error) => setError(e.message),
    );
  }, [userId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!setup) return;
    setBusy(true);
    try {
      await tutorApi.saveStudies(userId, setup);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!options || !setup) {
    return error
      ? <p role="alert" className="mt-4 text-sm text-red-800">Could not load the study setup: {error}</p>
      : <Loader2 className="mx-auto mt-8 h-6 w-6 animate-spin text-blue-500" aria-label="Loading the study setup" />;
  }

  const completed = new Set(setup.completed.map((c) => c.code));
  const toggleCompleted = (code: string) =>
    setSetup({
      ...setup,
      completed: completed.has(code) ? setup.completed.filter((c) => c.code !== code) : [...setup.completed, { code }],
      planned: setup.planned.filter((p) => p !== code),
    });
  const togglePlanned = (code: string) =>
    setSetup({
      ...setup,
      planned: setup.planned.includes(code) ? setup.planned.filter((p) => p !== code) : [...setup.planned, code],
    });

  return (
    <form onSubmit={save} className="mt-4 space-y-4 text-sm" aria-label="Set up your studies">
      <p className="text-slate-600">
        Tell the Tutor Agent about your studies. Your languages, interests, current courses and graduation date come
        from <Link href="/profile" className="font-medium text-blue-700 hover:underline">your profile</Link>.
      </p>
      <label className="block">
        <span className="font-medium text-slate-800">Degree programme</span>
        <select
          required
          value={setup.programme_id}
          onChange={(e) => setSetup({ ...setup, programme_id: e.target.value })}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        >
          {options.programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="font-medium text-slate-800">Study start</span>
        <input
          type="date"
          required
          value={setup.study_start}
          onChange={(e) => setSetup({ ...setup, study_start: e.target.value })}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
        />
      </label>
      <CourseChecklist legend="Completed courses" options={options} checked={completed} onToggle={toggleCompleted} />
      <CourseChecklist
        legend="Planned courses"
        options={{ ...options, courses: options.courses.filter((c) => !completed.has(c.code)) }}
        checked={new Set(setup.planned)}
        onToggle={togglePlanned}
      />
      {error && <p role="alert" className="text-red-800">Could not save: {error}</p>}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-lg border-0 bg-transparent px-3 py-1.5 text-xs font-semibold text-slate-600 hover:underline">
            Cancel
          </button>
        )}
        <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border-0 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Save studies
        </button>
      </div>
    </form>
  );
}

type ChecklistProps = { legend: string; options: CatalogOptions; checked: Set<string>; onToggle: (code: string) => void };

function CourseChecklist({ legend, options, checked, onToggle }: ChecklistProps) {
  return (
    <fieldset>
      <legend className="font-medium text-slate-800">{legend} <span className="font-normal text-slate-500">({checked.size})</span></legend>
      <ul className="mt-1 max-h-40 list-none space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 pl-2">
        {options.courses.map((c) => (
          <li key={c.code}>
            <label className="flex items-center gap-2 text-slate-700">
              <input type="checkbox" checked={checked.has(c.code)} onChange={() => onToggle(c.code)} />
              {c.label} <span className="text-xs text-slate-500">· {c.credits} cr</span>
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}
