/**
 * Copyable prompts for the home checklist, in the user's own voice. They name
 * pktx but not tools: the server's MCP instructions map them to the right
 * tools (create_resume, create_accomplishment, create_application,
 * link_resources, create_note, create_contact, add_contact_communication). A [bracketed]
 * last line marks where the user pastes their own text.
 */

export interface FirstRunPrompt {
  id: string
  title: string
  text: string
  /** Works only once a job is tracked (step 4). */
  needsJob?: boolean
  /** One line on what else it needs, shown above the text. */
  note?: string
}

/** Step 2. */
export const RESUME_PROMPT: FirstRunPrompt = {
  id: 'resume',
  title: 'Add my resume',
  text: [
    "Here's my resume. Save it to pktx as my main resume. Keep my wording, fill in every section you can, and tell me anything you couldn't place.",
    '[paste or attach your resume]',
  ].join('\n'),
}

/** Step 3. */
export const WIN_PROMPT: FirstRunPrompt = {
  id: 'win',
  title: 'Log a win',
  text: [
    'Save this win to pktx as an accomplishment. Capture what I did and what changed because of it, with numbers if I gave any. Ask me if something important is missing.',
    '[describe something you got done recently]',
  ].join('\n'),
}

/** Step 4. */
export const JOB_PROMPT: FirstRunPrompt = {
  id: 'application',
  title: 'Track a job',
  text: [
    'Track this job in pktx. Save the company, role, link, and the full posting.',
    '[paste the job link or posting]',
  ].join('\n'),
}

/**
 * Step 5: what the assistant can do with everything in one place. Always shown;
 * the needsJob ones say they wait on step 4. Any of those links something to
 * the application, and a link checks the step.
 */
export const WORK_PROMPTS: FirstRunPrompt[] = [
  {
    id: 'prep',
    title: 'Prep me for this job',
    needsJob: true,
    text: "Prep me for the job I just tracked in pktx. Pick my wins that fit it best, link them to the application, and tell me what to highlight and what's missing.",
  },
  {
    id: 'cover-letter',
    title: 'Draft a cover letter',
    needsJob: true,
    text: 'Draft a cover letter for the job I just tracked in pktx, using my resume and my best wins. Save it as a pktx note linked to the application.',
  },
  {
    id: 'email',
    title: 'Pull in the people',
    needsJob: true,
    note: 'Connect your email to your assistant too (most offer a Gmail or Outlook connector).',
    text: 'Search my email for messages about the job I just tracked in pktx. Add the people as pktx contacts, log each email as a communication with them, and link the contacts to the application.',
  },
  {
    id: 'about',
    title: 'Write my About section',
    text: 'Using my resume and wins in pktx, draft my LinkedIn About section and suggest a stronger headline.',
  },
  {
    id: 'match',
    title: 'Match me to a job',
    text: [
      "Here's a job I'm looking at. Using my resume and accomplishments in pktx, tell me which of my wins fit it best and what's missing.",
      '[paste the posting]',
    ].join('\n'),
  },
]

/** Shown once setup is done: the habits. */
export const MORE_PROMPTS: FirstRunPrompt[] = [
  {
    id: 'week',
    title: 'Log this week',
    text: 'Help me log this week. Ask what I finished, then save each win to pktx as its own accomplishment. Keep it quick.',
  },
  {
    id: 'interview',
    title: 'Interview me',
    text: 'Interview me about my current job, one question at a time. Turn my three best wins into pktx accomplishments: what I did and what changed because of it, with numbers where I have them.',
  },
]
