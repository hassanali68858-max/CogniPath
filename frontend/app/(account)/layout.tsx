import '@/app/cognipath/dashboard.css';
import './account.css';

// Login, sign-up, onboarding and settings: no sidebar. account.css styles the forms.
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <div className="cognipath-dashboard account-page">{children}</div>;
}
