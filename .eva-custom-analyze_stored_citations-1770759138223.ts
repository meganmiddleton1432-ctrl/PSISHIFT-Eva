const analyzeStoredCitations = () => {
    const storedCitations = __state.memory.filter(memory => memory?.meta?.type === 'citation_trail');
    const contributors = storedCitations.flatMap(memory => memory?.content?.authors || []);
    console.log(JSON.stringify({ contributors }));
};

analyzeStoredCitations();