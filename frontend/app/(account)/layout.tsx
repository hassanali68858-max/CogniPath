import '@/app/cognipath/dashboard.css';
import './account.css';

import { ThemeToggle } from '@/components/ThemeToggle';

// Login, sign-up, onboarding and settings: no sidebar. account.css styles the forms.
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="cognipath-dashboard account-page">
      <div className="account-theme fixed right-3 top-3 z-50 rounded-full bg-white/90 shadow-sm ring-1 ring-slate-900/10 backdrop-blur">
        <ThemeToggle showLabel={false} />
      </div>
      {children}
    </div>
  );
}
