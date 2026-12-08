import { Briefcase, GraduationCap, Route, Users } from 'lucide-react';

export function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white"><Route className="h-4 w-4" /></span>
      <span className="font-display text-xl font-semibold tracking-tight">CogniPath</span>
    </div>
  );
}

const POINTS = [
  { icon: GraduationCap, tone: 'acct-study', text: 'Study: courses, quizzes and deadlines' },
  { icon: Briefcase, tone: 'acct-career', text: 'Career: skills, jobs and applications' },
  { icon: Users, tone: 'acct-social', text: 'Social: events you will actually enjoy' },
];

/** Login and sign-up layout: brand panel on wide screens, the form card on the right. */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="acct-split">
      <aside className="acct-aside">
        <div className="acct-aside-brand">
          <span className="acct-logo"><Route size={18} /></span>
          CogniPath
        </div>
        <div>
          <h2 className="acct-aside-title">Your week, balanced.</h2>
          <p className="acct-aside-text">One plan for study, career and social life. The agents suggest, you decide.</p>
          <ul className="acct-points">
            {POINTS.map(({ icon: Icon, tone, text }) => (
              <li key={text}>
                <span className={`acct-point-icon ${tone}`}><Icon size={17} /></span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="acct-aside-foot"></p>
      </aside>

      <div className="acct-main">
        <div className="acct-mobile-brand"><Brand /></div>
        <div className="acct-card">
          <h1 className="acct-title">{title}</h1>
          {subtitle && <p className="acct-sub">{subtitle}</p>}
          <div className="acct-body">{children}</div>
        </div>
        {footer && <p className="acct-footer">{footer}</p>}
      </div>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="acct-error">{children}</p>;
}
