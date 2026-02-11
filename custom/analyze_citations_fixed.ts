import { Memory } from './types';

export function analyze_citations_fixed(memoryType: string, keyword: string): Array<Memory> {
    if (typeof __state !== 'undefined') {
        const relevantMemories = __state.memory.filter((memory: Memory) => memory.memoryType === memoryType && memory.content.includes(keyword));
        return relevantMemories.map(memory => ({
            content: memory.content,
            timestamp: memory.timestamp
        }));
    } else {
        throw new Error("State is not available");
    }
}
