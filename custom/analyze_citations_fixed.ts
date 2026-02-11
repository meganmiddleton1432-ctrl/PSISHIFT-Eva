import { Memory } from './types';

export function analyze_citations_fixed(memoryType: string, keyword: string): Array<Memory> {
    const memories = globalThis.memoryStore || []; // Updated to use global memoryStore
    const relevantMemories = memories.filter((memory: Memory) => memory.memoryType === memoryType && memory.content.includes(keyword));
    return relevantMemories.map(memory => ({
        content: memory.content,
        timestamp: memory.timestamp
    }));
}
