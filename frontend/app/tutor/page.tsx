import '../cognipath/dashboard.css';
import './tutor.css';

import TutorPageView from '@/components/cognipath/TutorPageView';

export const metadata = { title: 'Tutor · CogniPath' };

/** Tutor Agent page: the same structure as the Career and Event pages. */
export default function TutorPage() {
  return <TutorPageView />;
}
