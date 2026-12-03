# Architecture notes

Why architecture looks like this. One section per decision.

---

## API style: REST, not GraphQL

**Decision: stay REST.**

**Context.** Standard CRUD REST over resumes (JSON Resume document + section/entry endpoints), applications, accomplishments, notes, contacts, communications, plus tags, links, cross-resource search. Routes in `backend/src/pktx/api/routes.py` (~900 lines). Two consumers:

1. React SPA — fetch client in `frontend/src/services/api/`.
2. MCP tools (`backend/src/pktx/tools/*_tools.py`) — LLM calls shared service layer directly, no HTTP.

**GraphQL pros here:** client picks fields; cross-resource fetch in one round-trip; typed schema + codegen.

**GraphQL cons here:**
- New dep (strawberry/ariadne) + rewrite of working REST. Real cost, no user gain.
- N+1 risk → needs dataloaders; PG layer not built for that.
- Loses HTTP caching (GraphQL-over-POST).
- Per-field auth/rate-limit harder than per-route.
- MCP layer **already is** flexible-query interface for LLM. GraphQL would duplicate it.

**Cost to switch:** schema + resolvers + dataloaders (weeks); frontend client rewrite; error model → `200` + `errors[]`, rework toast/error handling; MCP gains nothing.

**Rationale.** GraphQL solves problems pktx lacks: many heterogeneous clients, deep graphs, over-fetch at scale. pktx = one SPA + one MCP layer, flat fixed-shape resources, working cacheable API.

**If pain appears** (e.g. view needs five round-trips): add one REST aggregate endpoint. Far cheaper than schema migration.
