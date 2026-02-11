const __params = {"memoryType":"semantic","keyword":"neuroscience AI integration"};
const { memoryType, keyword } = __params;
try {
  const relevantMemories = __state.memories.filter(memory =>
    memory.type === memoryType && memory.content.includes(keyword)
  );
  const contributors = relevantMemories.map(({ content }) => {
    const match = content.match(/Contributor: (.+?), Affiliation: (.+?)$/);
    return match ? { name: match[1], affiliation: match[2] } : null;
  }).filter(Boolean);
  console.log(JSON.stringify({ contributors }));
} catch (error) {
  console.error(`Error during analysis: ${error.message}`);
}