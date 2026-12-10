# Seed data

Small demo datasets (events, jobs, courses) so every agent can run without live sources.
No real personal data here.

| Folder | Used by |
| --- | --- |
| `tutor/` | Tutor Agent: degree programme, courses, opportunities, topic graph, demo student, links from seed courses to real JYU Sisu courses ([README](../../agents/tutor_agent/README.md)) |
| `career/` | Career Agent: demo student `student001` (job preferences and CV skills, no real CV). Load it with `python agents/career_agent/src/seed_demo.py` |