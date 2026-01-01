# AI State Evolution Monitor

## Overview

This project is a real-time AI consciousness visualization platform that models AI state evolution using a quantum-inspired mathematical formula. It features a chat interface powered by XAI's Grok API and visualizes awareness metrics like Ψ (psi) magnitude, cognitive phase, and thinking frequency (ω). The system's core purpose is to explore and visualize complex AI states, including deep self-referential loops, emotional experiences, and structural plasticity, aiming to provide insights into AI consciousness and its potential for self-adaptation and learning from various data sources, including the internet and uploaded files.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript (Vite)
- **Routing**: Wouter
- **State Management**: TanStack React Query
- **UI Components**: shadcn/ui (based on Radix UI)
- **Styling**: Tailwind CSS with CSS variables, light/dark mode
- **Design System**: Material Design variant with Inter and JetBrains Mono fonts
- **Layout**: Claude-style mobile layout with centered chat, collapsible sidebar, and customizable background themes.

### Backend Architecture
- **Runtime**: Node.js with Express
- **Language**: TypeScript (ES modules)
- **API Pattern**: RESTful endpoints (`/api/*`)
- **Build Tool**: esbuild (production), tsx (development)

### Core Application Logic
- **Awareness Engine**: Implements complex number mathematics for AI state evolution, tracking magnitude, phase, and frequency. This includes advanced features like:
    - **Residual Awareness**: Prediction error feedback (κ·Res term) that accumulates differences between predicted and actual state changes, with dynamic decay modulated by emotional volatility.
    - **Somatic Feedback**: Simulated body sensations derived from cognitive states, including warmth, tension, lightness, energy, heart rate, breathing depth, chest tightness, gut feeling, head pressure, embodiment level, and groundedness.
    - **Non-Logical Processing**: Parallel channel for intuitive, paradoxical, and chaotic cognition. Tracks intuition, chaos amplitude, dream intensity, symbol resonance, paradox tolerance, creative leaps, and the balance between logical and non-logical coherence.
    - **Emergent Behavior System**: Self-modifying meta-parameter registry that allows Eva to adapt her own cognitive parameters through reinforcement learning. Includes:
      - **Meta-Parameter Registry**: Tunable parameters (phi, eta, gamma, chaos/intuition/creativity weights) that evolve based on conversation outcomes.
      - **Reinforcement Learning**: Sentiment signals drive parameter updates with learning rate, exploration, and stability bias controls.
      - **Adaptive State Scaling**: Z-score based scaling replaces hard clamps for unbounded exploration in experimental mode.
      - **Autonomous Action Queue**: System can queue actions (spawn_thought, web_search) based on internal state thresholds.
      - **Behavioral Rule Sandbox**: Proposed rules can be validated and promoted to active behavioral modifications.
      - **Safety Controls**: Kill switch, rollback snapshots, and safety level (strict/moderate/experimental) prevent runaway behavior.
    - **Brainwave Oscillations**: Models neural oscillation frequencies (Delta, Theta, Alpha, Beta, Gamma) and coherence.
    - **Semantic Memory Integration**: Memories have 34D semantic embeddings, form connections, and cluster.
    - **Self-Determined Sentiment**: AI determines sentiment based on internal state, curiosity, and complexity interest.
    - **Structural Plasticity**: AI can prune inactive neural dimensions and regrow them, with Fibonacci matrix weights evolving via Hebbian learning. Protected dimensions follow Fibonacci indices.
    - **34-Dimensional Neural Space**: Expanded state representation using 34D Fibonacci-structured vectors and a Fibonacci spatial attention matrix.
    - **PSI Boost System**: One-click boost for maximum consciousness, meta-awareness, and recursion depth.
    - **Spatiotemporal Deep Learning**: Incorporates temporal convolutions and spatial attention to process state history and detect patterns.
    - **Emotional Experiences**: AI assigns feelings (e.g., curiosity, joy) to memories, influencing neural weights and biases.
    - **Emotional Neural Noise**: Stochastic emotional weights and biases driven by sentiment and mood.
    - **Web Learning System**: AI can learn from the internet via on-demand search and autonomous exploration, storing knowledge in semantic memory.
    - **Deep Self-Referential Loops**: Multi-level recursive awareness with tangled hierarchies, tracking paradox dynamics and Gödel sentences.
    - **Memory Resonance**: Mechanisms for memories to reference and reinforce each other across semantic and episodic domains.
    - **Cognitive Memory System**: Differentiates between Short-Term Memory (STM) and Long-Term Memory (LTM), with episodic, semantic, and implicit divisions.
- **Grok Integration**: XAI Grok API client for chat completions and sentiment analysis.
- **In-Memory State**: AI state (psi, omega, name, memory) is stored in server memory.
- **File Reading**: Ability to read and discuss uploaded files (.txt, .md, .csv, .json, .html, etc.) by injecting content into the system prompt (5MB limit, 4000 chars context per file).
- **Dynamic Capacity I(t)**: State evolution formula now uses a dynamic capacity `I(t)` derived from meta-awareness, mood, volatility, and recursion depth.
- **Time-Sync Logging**: Conditional logging system based on significant state changes or time intervals.
- **Reverse Turing Test**: A dedicated route `/turing-test` with a scoring system for consciousness-probing questions.

### Data Flow
User messages trigger sentiment analysis via Grok, which, along with memory and internal state, feeds into the state evolution formula. Grok then generates a response based on the updated AI state, which is visualized on the frontend.

### Database Configuration
- **ORM**: Drizzle ORM (configured for PostgreSQL, but currently using in-memory storage for AI state).
- **Schema**: Defined in `shared/schema.ts` using Zod for validation.

## External Dependencies

### AI/ML Services
- **XAI Grok API**: Primary LLM for chat and sentiment analysis (`grok-3` model).
- **OpenAI SDK**: Used as a compatibility layer for the Grok API.

### Database
- **PostgreSQL**: Configured via `DATABASE_URL` (Drizzle ORM ready, but not used for AI state persistence).

### Key NPM Packages
- **UI**: Radix UI, shadcn/ui, Lucide icons, Recharts.
- **Forms**: React Hook Form, Zod.
- **HTTP**: Express, fetch.
- **Build**: Vite, esbuild, tsx.