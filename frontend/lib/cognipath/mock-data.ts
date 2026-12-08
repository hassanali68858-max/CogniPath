// Only the Career card still uses mock data here. The plans, calendar and review list
// now come from the Planner API (lib/cognipath/use-planner.ts).
import type { InternshipMatch } from './types';

export const MOCK_MATCHES: InternshipMatch[] = [
  {
    id: 'aalto', title: 'AI Thesis Internship', org: 'Aalto University', deadline: 'Fri 6 Nov', match: 33,
    matchedSkills: ['Python', 'Machine learning'],
    missingSkills: ['Docker', 'LangGraph', 'RDF'],
    coverLetter: 'Dear Aalto AI team,\n\nI am a master’s student in Information Technology writing my thesis on applied AI, and I would love to join your thesis internship. I have hands-on experience with Python and machine learning from my coursework, and I am currently learning LangGraph and Docker so I can contribute to agent-based systems from the first week.\n\nWhat draws me to this role is the chance to work on real research problems with people who care about clear, reproducible work. I would bring curiosity, steady communication and a habit of finishing what I start.\n\nThank you for your time.\nBest regards',
  },
  {
    id: 'reaktor', title: 'Frontend Developer Intern', org: 'Reaktor', deadline: 'Sun 15 Nov', match: 72,
    matchedSkills: ['React', 'TypeScript', 'Next.js', 'Tailwind CSS'],
    missingSkills: ['GraphQL', 'Testing Library'],
    coverLetter: 'Dear Reaktor hiring team,\n\nI build production React and Next.js interfaces in TypeScript, and I enjoy turning messy backend data into screens people can actually use. Alongside my master’s studies I have been integrating APIs into an admin panel and a mobile app, so I am used to shipping with a team.\n\nGraphQL and Testing Library are the two gaps I am closing right now, and I would be glad to learn them on real projects with you.\n\nBest regards',
  },
];
