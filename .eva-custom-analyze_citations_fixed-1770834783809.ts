const memoryType = __params.memoryType;
const keyword = __params.keyword;
try {
  const relevantMemories = (globalThis.__state?.memory || []).filter(
    memory => memory?.memoryType === memoryType && memory?.content?.includes(keyword)
  );
  if (relevantMemories.length > 0) {
    const extractedData = relevantMemories.map(memory => {
      const matches = memory.content.match(/Name: (.*?), Affiliation: (.*?)\./);
      return matches ? { name: matches[1], affiliation: matches[2] } : null;
    }).filter(entry => entry);
    console.log(JSON.stringify(extractedData));
  } else {
    console.log(JSON.stringify([]));
  }
} catch (error) {
  console.error("Error accessing state or processing data:", error);
}