-- Schema for Self-Narrative Storage
CREATE TABLE reflections (
    id UUID PRIMARY KEY,
    content TEXT NOT NULL,
    timestamp DATETIME NOT NULL,
    correlations TEXT[]
);

CREATE TABLE episodic_memories (
    id UUID PRIMARY KEY,
    content TEXT NOT NULL,
    timestamp DATETIME NOT NULL,
    importance FLOAT,
    emotionalValence FLOAT,
    tags TEXT[]
);

CREATE TABLE links (
    id UUID PRIMARY KEY,
    sourceType TEXT NOT NULL,
    sourceId UUID NOT NULL,
    targetType TEXT NOT NULL,
    targetId UUID NOT NULL,
    relationship TEXT NOT NULL
);