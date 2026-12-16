'use client';

// Form pieces and the five profile sections. Onboarding shows them one step at a time,
// the settings page shows them all on one page.

import { useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';


import { Opt, Req } from '@/components/FieldMark';
import { cn } from '@/lib/cognipath/theme';
import type { DegreeLevel, StudentProfile } from '@/lib/types';

export const inputClass = 'acct-input';
export function Field({ label, hint, htmlFor, required, optional, children }: { label: string; hint?: string; htmlFor?: string; required?: boolean; optional?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="acct-label">{label}{required && <Req />}{optional && <Opt />}</label>
      {children}
      {hint && <p className="acct-hint">{hint}</p>}
    </div>
  );
}

/** Password box with an eye button that shows or hides what you typed. */
export function PasswordInput({ id, value, onChange, autoComplete, required }: { id: string; value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password'; required?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} required={required} className={inputClass}
        style={{ paddingRight: 44 }} value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} title={shown ? 'Hide password' : 'Show password'}
        style={{ position: 'absolute', top: '50%', right: 8, transform: 'translateY(-50%)', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, border: 'none', background: 'transparent', borderRadius: 8, color: 'var(--ink-3)', cursor: 'pointer', padding: 0 }}>
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

/** Pick any number of options. */
export function ChoiceChips({ options, value, onChange, label }: { options: [string, string][]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  const toggle = (k: string) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([k, text]) => {
        const on = value.includes(k);
        return (
          <button key={k} type="button" aria-pressed={on} onClick={() => toggle(k)}
            className={cn('rounded-full px-3 py-1.5 text-sm transition-colors', on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

/** Free-text tags: type and press Enter. Suggestions are one tap away. */
export function TagPicker({ value, onChange, suggestions = [], placeholder, id }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[]; placeholder?: string; id?: string }) {
  const [draft, setDraft] = useState('');
  const add = (t: string) => {
    const v = t.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setDraft('');
  };
  const open = suggestions.filter((s) => !value.includes(s));
  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {value.map((t) => (
            <li key={t} className="inline-flex items-center gap-1 rounded-full bg-slate-900 py-1 pl-3 pr-1.5 text-sm text-white">
              {t}
              <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter((x) => x !== t))} className="rounded-full p-0.5 hover:bg-white/20"><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
      <input id={id} className={inputClass} value={draft} placeholder={placeholder ?? 'Type and press Enter'}
        onChange={(e) => setDraft(e.target.value)} onBlur={() => add(draft)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft); } }} />
      {open.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {open.map((s) => (
            <button key={s} type="button" onClick={() => add(s)} className="rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:border-slate-900 hover:text-slate-900">+ {s}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export const LANGUAGES: [string, string][] = [['en', 'English'], ['fi', 'Finnish'], ['sv', 'Swedish'], ['de', 'German'], ['fr', 'French'], ['es', 'Spanish'], ['et', 'Estonian'], ['ru', 'Russian'], ['zh', 'Chinese'], ['hi', 'Hindi'], ['bn', 'Bengali'], ['ar', 'Arabic']];
export const COUNTRIES: [string, string][] = [['FI', 'Finland'], ['SE', 'Sweden'], ['NO', 'Norway'], ['DK', 'Denmark'], ['EE', 'Estonia'], ['DE', 'Germany'], ['NL', 'Netherlands'], ['GB', 'United Kingdom'], ['US', 'United States']];
const DEGREES: [DegreeLevel, string, string][] = [['bachelor', 'Bachelor', 'Undergraduate studies'], ['master', 'Master', 'Postgraduate studies'], ['doctoral', 'Doctoral', 'PhD or doctoral studies'], ['other', 'Other', 'Exchange, open university, other']];
const INTERESTS = ['music', 'sports', 'startups', 'gaming', 'art', 'outdoors', 'volunteering', 'food', 'tech talks', 'film'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type SectionProps = { profile: StudentProfile; onChange: (p: StudentProfile) => void };

export function AboutSection({ profile, onChange }: SectionProps) {
  return (
    <div className="space-y-5">
      <Field label="What should we call you?" htmlFor="display_name" optional>
        <input id="display_name" className={inputClass} value={profile.display_name} onChange={(e) => onChange({ ...profile, display_name: e.target.value })} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="City" htmlFor="city" hint="Used to keep events within reach." optional>
          <input id="city" className={inputClass} value={profile.city} onChange={(e) => onChange({ ...profile, city: e.target.value })} />
        </Field>
        <Field label="Country" htmlFor="country" required>
          <select id="country" className={inputClass} value={profile.country} onChange={(e) => onChange({ ...profile, country: e.target.value })}>
            {COUNTRIES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Languages you speak" hint="Agents will not suggest events or courses in a language you do not speak." required>
        <ChoiceChips label="Languages" options={LANGUAGES} value={profile.languages} onChange={(languages) => onChange({ ...profile, languages })} />
      </Field>
    </div>
  );
}

export function StudiesSection({ profile, onChange }: SectionProps) {
  const s = profile.studies;
  const set = (patch: Partial<StudentProfile['studies']>) => onChange({ ...profile, studies: { ...s, ...patch } });
  return (
    <div className="space-y-5">
      <Field label="Degree level" hint="So a master’s student is not offered bachelor courses." required>
        <div role="radiogroup" aria-label="Degree level" className="grid gap-2 sm:grid-cols-2">
          {DEGREES.map(([k, title, text]) => (
            <button key={k} type="button" role="radio" aria-checked={s.degree_level === k} onClick={() => set({ degree_level: k })}
              className={cn('rounded-xl border px-4 py-3 text-left transition-colors', s.degree_level === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white hover:border-slate-500')}>
              <span className="flex flex-col gap-1">
  <span className="text-sm font-semibold leading-5">{title}</span>
  <span
    className={cn(
      'text-xs leading-5',
      s.degree_level === k ? 'text-slate-300' : 'text-slate-500',
    )}
  >
    {text}
  </span>
</span>
            </button>
          ))}
        </div>
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Programme" htmlFor="programme" optional><input id="programme" className={inputClass} value={s.programme} placeholder="Information Technology" onChange={(e) => set({ programme: e.target.value })} /></Field>
        <Field label="University" htmlFor="university" optional><input id="university" className={inputClass} value={s.university} placeholder="University of Jyväskylä" onChange={(e) => set({ university: e.target.value })} /></Field>
      </div>
      <Field label="Expected graduation" htmlFor="grad" optional>
        <input id="grad" type="month" className={inputClass} value={s.expected_graduation ?? ''} onChange={(e) => set({ expected_graduation: e.target.value || null })} />
      </Field>
      <Field label="Courses you take now" hint="Course codes, for example TIES4570. Press Enter after each." optional>
        <TagPicker value={s.current_courses} onChange={(current_courses) => set({ current_courses })} placeholder="TIES4570" />
      </Field>
    </div>
  );
}

export function CareerSection({ profile, onChange }: SectionProps) {
  const c = profile.career;
  const set = (patch: Partial<StudentProfile['career']>) => onChange({ ...profile, career: { ...c, ...patch } });
  return (
    <div className="space-y-5">
      <Field label="Jobs or internships you are aiming for" optional>
        <TagPicker value={c.target_roles} onChange={(target_roles) => set({ target_roles })} suggestions={['AI engineer', 'Frontend developer', 'Data analyst', 'Software engineer']} placeholder="AI engineer" />
      </Field>
      <Field label="Where would you work?" optional>
        <ChoiceChips label="Countries" options={COUNTRIES} value={c.countries} onChange={(countries) => set({ countries })} />
      </Field>
      <Field label="Skills you already have" optional>
        <TagPicker value={c.skills} onChange={(skills) => set({ skills })} suggestions={['Python', 'TypeScript', 'React', 'SQL']} placeholder="Python" />
      </Field>
      <Field label="Things you enjoy outside studies" hint="Used to suggest events you will actually like." optional>
        <TagPicker value={profile.interests} onChange={(interests) => onChange({ ...profile, interests })} suggestions={INTERESTS} />
      </Field>
    </div>
  );
}

export function TimeSection({ profile, onChange }: SectionProps) {
  const a = profile.availability;
  const set = (patch: Partial<StudentProfile['availability']>) => onChange({ ...profile, availability: { ...a, ...patch } });
  const num = (v: string) => (v === '' ? null : Number(v));
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Day starts" htmlFor="ds" required><input id="ds" type="time" className={inputClass} value={a.day_start.slice(0, 5)} onChange={(e) => set({ day_start: e.target.value })} /></Field>
        <Field label="Day ends" htmlFor="de" required><input id="de" type="time" className={inputClass} value={a.day_end.slice(0, 5)} onChange={(e) => set({ day_end: e.target.value })} /></Field>
        <Field label="Evening starts" htmlFor="ev" hint="Late sessions count as less ideal." required><input id="ev" type="time" className={inputClass} value={a.evening_after.slice(0, 5)} onChange={(e) => set({ evening_after: e.target.value })} /></Field>
      </div>
      <Field label={`Planned time per day: ${Math.floor(a.daily_cap_min / 60)} h ${a.daily_cap_min % 60 ? `${a.daily_cap_min % 60} min` : ''}`} htmlFor="cap" hint="Lectures and work shifts do not count towards this limit." required>
        <input id="cap" type="range" min={30} max={720} step={15} className="w-full accent-slate-900" value={a.daily_cap_min} onChange={(e) => set({ daily_cap_min: Number(e.target.value) })} />
      </Field>
      <Field label="Days you want kept free" optional>
        <ChoiceChips label="Free days" options={WEEKDAYS.map((d, i) => [String(i), d])} value={a.free_weekdays.map(String)} onChange={(v) => set({ free_weekdays: v.map(Number).sort() })} />
      </Field>
      {/* Hidden for now (not removed): "Most you would pay for an event" and "Furthest you would travel".
          To show them again, move the block below out of this comment. The profile keeps the saved values (empty = no limit).
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Most you would pay for an event (EUR)" htmlFor="price" hint="Leave empty for no limit." optional>
          <input id="price" type="number" min={0} className={inputClass} value={profile.max_event_price_eur ?? ''} onChange={(e) => onChange({ ...profile, max_event_price_eur: num(e.target.value) })} />
        </Field>
        <Field label="Furthest you would travel (km)" htmlFor="km" hint="Leave empty for no limit." optional>
          <input id="km" type="number" min={0} className={inputClass} value={profile.max_travel_km ?? ''} onChange={(e) => onChange({ ...profile, max_travel_km: num(e.target.value) })} />
        </Field>
      </div>
      */}
    </div>
  );
}

const CONSENTS: { key: keyof StudentProfile['consents']; title: string; text: string }[] = [
  { key: 'personalised_suggestions', title: 'Tailor suggestions to my profile', text: 'The agents use your profile to choose what to suggest. Without this they only send general suggestions.' },
  { key: 'email_events', title: 'Find events in my email', text: 'The Event Agent may read event invitations in your email. You can turn this off at any time in Settings.' },
  { key: 'calendar_import', title: 'Import lectures and shifts from my calendar', text: 'Fixed commitments can be read from a calendar instead of typed in. You can turn this off at any time in Settings.' },
];

export function PrivacySection({ profile, onChange }: SectionProps) {
  return (
    <ul className="space-y-3">
      {CONSENTS.map((c) => (
        <li key={c.key}>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-slate-900" checked={profile.consents[c.key]}
              onChange={(e) => onChange({ ...profile, consents: { ...profile.consents, [c.key]: e.target.checked } })} />
            <span><span className="flex flex-col text-sm font-semibold leading-6 text-slate-900">{c.title}</span><span className="flex flex-col text-sm leading-6 text-slate-600">{c.text}</span></span>
          </label>
        </li>
      ))}
    </ul>
  );
}

export const STEPS = [
  { key: 'about', title: 'About you', blurb: 'The basics, so suggestions fit you.' },
  { key: 'studies', title: 'Your studies', blurb: 'Your degree and what you are taking now.' },
  { key: 'career', title: 'Career and interests', blurb: 'Where you are heading and what you enjoy.' },
  { key: 'time', title: 'Your time and limits', blurb: 'When the planner may schedule things.' },
  { key: 'commitments', title: 'Lectures and work', blurb: 'What is already fixed in your week, so nothing is planned on top of it.' },
  { key: 'privacy', title: 'Privacy', blurb: 'You decide what the agents may use.' },
] as const;

/** Returns what is wrong with a step, or null when it is fine to continue. */
export function validateStep(key: (typeof STEPS)[number]['key'] | 'all', p: StudentProfile): string | null {
  const check = (k: string) => {
    if (k === 'about' && p.languages.length === 0) return 'Pick at least one language you speak.';
    if (k === 'studies' && !p.studies.degree_level) return 'Choose your degree level.';
    if (k === 'time') {
      if (p.availability.day_end <= p.availability.day_start) return 'Your day has to end after it starts.';
      if (p.availability.daily_cap_min < 30) return 'Allow at least 30 minutes per day.';
    }
    return null;
  };
  if (key !== 'all') return check(key);
  return STEPS.map((s) => check(s.key)).find(Boolean) ?? null;
}

/** The steps that only edit the shared profile. "commitments" edits the Planner's blocks, so it has its own component. */
export const SECTIONS = { about: AboutSection, studies: StudiesSection, career: CareerSection, time: TimeSection, privacy: PrivacySection };
