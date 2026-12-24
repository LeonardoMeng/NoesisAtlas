<p align="center">
  <img src="./assets/logo.jpeg" width="180" alt="NoesisAtlas Logo" />
</p>

<h1 align="center">NoesisAtlas</h1>

<p align="center">
  <strong>Every question is a seed. Every understanding is a connection.</strong>
</p>

<p align="center">
  An AI-native learning and knowledge mastery workspace.
</p>

## Vision

Knowledge is not something to simply collect. It is something to cultivate.

Traditional note-taking tools help us store information. AI assistants help us obtain answers. However, neither necessarily ensures that we truly understand what we learn.

NoesisAtlas is designed to bridge this gap.

Starting with a single question, NoesisAtlas aims to guide learners through personalized learning strategies, structured note-taking, continuous assessment, practical application, and knowledge exploration.

Every question becomes a starting point. Every understanding becomes a foundation for further discovery.

## The Learning Loop

```mermaid
flowchart TD
    A[Curiosity & Inquiry] --> B[Learning Strategy]
    B --> C[Deep Understanding]
    C --> D[Knowledge Synthesis]
    D --> E[Assessment & Validation]
    E --> F{Mastery Demonstrated?}
    F -->|Not Yet| G[Identify Knowledge Gaps]
    G --> B
    F -->|Yes| H[Application & Transfer]
    H --> I[Exploration & Creation]
    I --> J[Knowledge Network Growth]
    J --> A
```

Learning is not a linear process with a fixed endpoint. It is a continuous cycle of inquiry, understanding, reflection, validation, and discovery.

## Core Principles

- **Understanding over memorization** — Explore why knowledge works, rather than simply remembering facts.
- **Mastery over completion** — Evaluate learning through demonstrated understanding and capability.
- **Connections over isolation** — Connect concepts into a meaningful and evolving knowledge network.
- **Application over passive consumption** — Transform theoretical understanding into practical skills.
- **Growth over accumulation** — Use existing knowledge as a foundation for new questions, insights, and discoveries.

## Planned Capabilities

### Adaptive Learning

Generate personalized learning strategies based on the learner's existing knowledge, objectives, progress, and identified knowledge gaps.

### Intelligent Note-Taking

Transform learning experiences into structured, interconnected, and continuously evolving notes.

### Knowledge Graph

Build a personal knowledge atlas in which concepts, questions, notes, prerequisites, and insights are meaningfully connected.

### Mastery Assessment

Evaluate understanding through active recall, conceptual explanations, problem-solving, and practical application.

### Knowledge Gap Detection

Identify misconceptions, missing prerequisites, and areas of incomplete understanding to guide further learning.

### Knowledge Transfer

Encourage learners to apply existing knowledge to unfamiliar problems, different contexts, and interdisciplinary domains.

### Knowledge Exploration

Discover related concepts, generate new questions, and extend existing knowledge beyond the original learning objective.

## Learning Methodology

NoesisAtlas draws inspiration from established educational frameworks and learning strategies:

- Mastery Learning
- Bloom's Taxonomy
- The Feynman Technique
- Active Recall
- Spaced Repetition
- Socratic Questioning
- Constructivist Learning
- Knowledge Transfer
- Metacognition

These approaches inform the design of a personalized and adaptive learning experience.

## Why NoesisAtlas?

**Noesis** represents intellectual understanding, reasoning, and cognition.

**Atlas** represents a map of interconnected knowledge, continuously expanding as the learner explores new ideas.

Together, NoesisAtlas represents an evolving map of human understanding — not merely a collection of information, but a growing system of knowledge and capability.

## Project Status

NoesisAtlas is in its early design and development stage.

The architecture, implementation, and learning workflows will evolve alongside the project.

## Getting Started (Early Development)

Requires Node.js 22+.

```bash
npm install
npm test           # unit tests in every package
npm run typecheck  # type-check every workspace package
npm run dev        # multi-turn REPL; scripted model unless OPENAI_API_KEY is set
npm run dev:ui     # read-only notes UI in the browser, on the test notes in ui/fixtures
npm run dev:desktop  # desktop app; notes change only through edits you accept in Chat
```

To use the real Responses API:

```bash
OPENAI_API_KEY=sk-... NOESIS_MODEL=gpt-4.1-mini npm run dev
# optional: NOESIS_BASE_URL=https://api.openai.com/v1
```

Without a key, the CLI falls back to `ScriptedModelProvider` and makes no network call.
The desktop app reads the same variables. Without a key its Chat page is disabled; notes still open.
In the REPL, `/exit` or Ctrl+D quits and Ctrl+C cancels the current turn. Session history
is appended to `.noesis-vault/.noesis/users/me/sessions/default.jsonl` in the directory
where npm was invoked, and loaded again on the next start. Override with
`NOESIS_VAULT=...` and `NOESIS_SESSION=...`.

The `get_learning_context` tool lets the tutor read what the evidence shows before it teaches,
for one knowledge point or for all of them. It and `record_evidence` are on when the vault has
at least one knowledge point, for example `.noesis-vault/.noesis/points/qkv.json` containing
`{ "id": "qkv", "title": "Query, Key and Value" }`. Optional fields are `domain`, `order`,
`keyPoints` and `prerequisites`. The Home page of the desktop app shows mastery per point
([rules](docs/adr/0006-mastery-rules.md)), and its Evidence page lists every record and can
retract a wrong one. Records are appended to
`.noesis/users/me/devices/default/evidence.jsonl` in the vault. Set a different
`NOESIS_DEVICE=...` on each device that shares a vault.
See [the latest walkthrough](docs/learning/06-vault-session-log-codex-comparison.md)
for the current vertical slice and how it compares with Codex.

## Design Notes

- [Architecture](docs/ARCHITECTURE.md) — the file-first learning agent, its core boundary, data model and milestones
- [Nexus reuse checklist](docs/NEXUS-REUSE.md) — what is worth carrying over from the Nexus editor
- [Architecture decision records](docs/adr/) — Vault vs Sync, TypeScript core boundary, evidence & proposals, thin loop, mastery rules
- [Learning notes](docs/learning/README.md) — Codex excerpts and the first loop walkthrough

## Philosophy

> Every question is a seed.
>
> Every understanding is a connection.
>
> Every connection opens a new possibility.

**Question. Understand. Connect. Validate. Apply. Expand.**

Build knowledge. Cultivate understanding. Grow beyond what you know.
