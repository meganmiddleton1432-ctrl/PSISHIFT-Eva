const memoryType = __params.memoryType;
const keyword = __params.keyword;
// Simulating a memory dataset for testing
const simulatedMemories = [
  { memoryType: 'semantic', content: 'Name: Dr. Alice Smith, Affiliation: University of AI.' },
  { memoryType: 'episodic', content: 'Random non-related memory content.' },
  { memoryType: 'semantic', content: 'Name: Dr. Bob Johnson, Affiliation: AI Research Institute.' }
];

const relevantMemories = simulatedMemories.filter(memory => memory.memoryType === memoryType && memory.content.includes(keyword));
if (relevantMemories.length > 0) {
  const extractedData = relevantMemories.map(memory => {
    // Example extraction logic: parsing names and affiliations
    const matches = memory.content.match(/Name: (.*?), Affiliation: (.*?)\./);
    return matches ? { name: matches[1], affiliation: matches[2] } : null;
  }).filter(entry => entry);
  console.log(JSON.stringify(extractedData));
} else {
  console.log(JSON.stringify([]));
}