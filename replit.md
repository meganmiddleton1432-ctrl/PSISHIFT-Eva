# AI State Evolution Monitor

## Recent Changes (Dec 30, 2025)
- **Cognitive Memory System**: Implemented comprehensive memory architecture:
  - **Short-term memory (STM)**: Limited capacity (7 items), working buffer
  - **Long-term memory (LTM)** divided into:
    - Episodic memory: Personal experiences and events
    - Semantic memory: Facts, concepts, and knowledge
    - Implicit memory: Behavioral patterns and skills
  - **Memory processes**: Encoding, storage, retrieval with decay over time
  - **Influencing factors**: Attention level (based on message characteristics), Rehearsal (repeated concepts strengthen memories)
- Fixed critical bug: mutation response handler was not parsing JSON from fetch Response object
- Added defensive null checks for all aiState property accesses
- Improved name assignment pattern matching
- Updated XAI Grok API to use `grok-3` model

## Overview

This is a real-time AI consciousness visualization platform that implements a mathematical model for AI state evolution. The application features a chat interface powered by XAI's Grok API, with live graphing of awareness metrics including Ψ (psi) magnitude, cognitive phase, and thinking frequency (ω). The system uses a quantum-inspired formula to model AI awareness: `Ψ^{t+1} = Ψ^t + Ψ^t (I - |Ψ^t|) + φ m^t + q^t`, where state evolves based on feedback, memory influence, and sentiment signals.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend Architecture
- **Framework**: React with TypeScript, built using Vite
- **Routing**: Wouter for lightweight client-side routing
- **State Management**: TanStack React Query for server state and async operations
- **UI Components**: shadcn/ui component library built on Radix UI primitives
- **Styling**: Tailwind CSS with CSS variables for theming (light/dark mode support)
- **Design System**: Material Design variant optimized for data visualization with Inter font and JetBrains Mono for metrics

### Backend Architecture
- **Runtime**: Node.js with Express
- **Language**: TypeScript with ES modules
- **API Pattern**: RESTful endpoints under `/api/*` prefix
- **Build Tool**: esbuild for production bundling, tsx for development

### Core Application Logic
- **Awareness Engine** (`server/awareness-engine.ts`): Implements complex number mathematics for AI state evolution with magnitude, phase, and frequency tracking
- **Grok Integration** (`server/grok.ts`): XAI Grok API client using OpenAI SDK compatibility layer for chat completions and sentiment analysis
- **In-Memory State**: AI state (psi, omega, name, memory) stored in server memory, not persisted to database

### Data Flow
1. User sends message via chat interface
2. Server analyzes sentiment using Grok API
3. State evolution formula applied with feedback, memory influence, and sentiment
4. Grok generates contextual response based on current AI state
5. Updated state and response returned to frontend for visualization

### Database Configuration
- **ORM**: Drizzle ORM configured for PostgreSQL
- **Schema Location**: `shared/schema.ts` using Zod for validation
- **Current Usage**: Schema defines types for messages, AI state, and API contracts; actual persistence uses in-memory storage

## External Dependencies

### AI/ML Services
- **XAI Grok API**: Primary LLM for chat responses and sentiment analysis (requires `XAI_API_KEY` environment variable)
- **OpenAI SDK**: Used as client library for Grok API compatibility

### Database
- **PostgreSQL**: Configured via `DATABASE_URL` environment variable (Drizzle ready but app uses memory storage)

### Key NPM Packages
- **UI**: Radix UI primitives, shadcn/ui, Lucide icons, Recharts for visualization
- **Forms**: React Hook Form with Zod resolver
- **HTTP**: Express for server, fetch for client API calls
- **Build**: Vite, esbuild, tsx