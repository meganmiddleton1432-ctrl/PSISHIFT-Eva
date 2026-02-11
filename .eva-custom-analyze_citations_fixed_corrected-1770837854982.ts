import { AIState } from 'eva';

export async function analyze_citations_fixed_corrected(params) {
    if (!params.memoryType || !params.keyword) {
        throw new Error('Missing parameters: memoryType and keyword are required.');
    }

    const memories = AIState.memory.filter(entry => entry.type === params.memoryType && entry.content.includes(params.keyword));
    const contributors = memories.map(memory => {
        const match = memory.content.match(/\b[A-Z][a-z]+ [A-Z][a-z]+\b/); // Example regex for names
        return match ? match[0] : null;
    }).filter(Boolean);

    console.log(JSON.stringify({ contributors }));
    return contributors;
}