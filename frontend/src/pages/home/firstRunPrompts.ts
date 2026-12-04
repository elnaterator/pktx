/**
 * Copyable prompts for the home checklist. The assistant runs these; the
 * tools named here match the short server instructions.
 */

export interface FirstRunPrompt {
  id: string
  title: string
  text: string
}

export const RESUME_PROMPT: FirstRunPrompt = {
  id: 'resume',
  title: 'Add my resume',
  text: [
    'I pasted or attached my resume below, in whatever format I have.',
    'Map it to a JSON Resume document and call create_resume so it becomes my base resume.',
    'The first resume should be the default.',
    'Use update_resume_basics if the name, headline, or summary needs a fix.',
  ].join(' '),
}

export const MORE_PROMPTS: FirstRunPrompt[] = [
  {
    id: 'interview',
    title: 'Interview me',
    text: [
      'Interview me about my current role and log 3 accomplishments.',
      'Call create_accomplishment once per win.',
      'Title is required. Add situation, task, action, and result when I give them.',
    ].join(' '),
  },
  {
    id: 'week',
    title: 'This week',
    text: [
      'Log what I shipped this week.',
      'Ask what I finished, then call create_accomplishment once for each win.',
    ].join(' '),
  },
  {
    id: 'application',
    title: 'Track a job',
    text: [
      "Here's a job posting, track it as an application.",
      'Call create_application with the company, position, posting URL, and the posting text as the description.',
    ].join(' '),
  },
]
