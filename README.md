# pktx

**Your career context, ready for your AI assistant.**

pktx ("personal context") keeps your professional data in one place: resumes, job applications, accomplishments, notes and contacts. You use it through a web app, and AI assistants reach it through [MCP](https://modelcontextprotocol.io). Ask Claude, ChatGPT or Cursor to tailor a resume, draft a cover letter or prep for an interview, and it works from your real history, not whatever you paste into the chat.

## Why pktx

- **Log wins as they happen.** Record accomplishments in STAR form and tag them, so the strong examples are on hand when you need them.
- **One source, many resumes.** Keep resume versions in the open [JSON Resume](https://jsonresume.org) format, tailor one per job, and export a PDF in one of six themes.
- **Track the search.** Follow applications from "Interested" to "Offer", and link notes, contacts and messages to them.
- **Cover letters included.** Write a note in Markdown and download it as a letter PDF under your resume header.
- **Works with your assistant.** Add one URL and sign in through the browser. There's no API key to manage. The `/connect` page has steps for Claude, ChatGPT, Cursor, VS Code and more.
- **Yours to run.** Self-host it with Docker, export all your data as JSON at any time, and it's MIT licensed.

## Quick start

You need [Docker](https://docs.docker.com/get-docker/), `make` and a free [Clerk](https://clerk.com) account for sign-in.

1. Set up Clerk ([guide](docs/mcp-auth.md#clerk-setup-one-time)).
2. Copy `.env.example` to `.env` and fill in the Clerk values ([all settings](docs/configuration.md)).
3. Start it:

```bash
make run
```

This starts the app and PostgreSQL. Your data persists in a Docker volume.

| | |
|---|---|
| Web app | http://localhost:8000 |
| MCP endpoint | http://localhost:8000/mcp |
| REST API | http://localhost:8000/api |

## Connect an assistant

Open **Connect AI** in the app for steps tailored to your assistant, or add the URL directly:

```bash
claude mcp add --transport http pktx http://localhost:8000/mcp
```

More clients and the hosted-client setup: [docs/connecting-assistants.md](docs/connecting-assistants.md).

## Docs

- [Configuration](docs/configuration.md): environment variables
- [Connecting assistants](docs/connecting-assistants.md)
- [MCP authentication](docs/mcp-auth.md): how sign-in works
- [Deploying to AWS](docs/deployment.md): Lambda, Terraform, CI/CD
- [All docs](docs/README.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and conventions. Report security issues as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
