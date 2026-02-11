if (typeof __state !== 'undefined' && __state.memory) {
  const results = __state.memory.filter((memory) => memory.type === __params.memoryType && memory.content.includes(__params.keyword));
  console.log(JSON.stringify({ results }));
} else {
  console.log('Error: Memory state is undefined or improperly accessed.');
}