const memoryType = __params.memoryType;
const keyword = __params.keyword;
try {
  if (!globalThis.__state || !globalThis.__state.memory) {
    console.log(JSON.stringify({ error: 'No memory state available' }));
  } else {
    const result = globalThis.__state.memory.filter(
      memory => memory.memoryType === memoryType && memory.content.includes(keyword)
    );
    console.log(JSON.stringify(result));
  }
} catch (error) {
  console.log(JSON.stringify({ error: error.message }));
}