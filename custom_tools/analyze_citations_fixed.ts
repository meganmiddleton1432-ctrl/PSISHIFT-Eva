const analyzeCitations = ({ memoryType, keyword }) => {
  // Ensure __state is accessed properly for memory filtering
  try {
    const relevantMemories = __state.memory?.filter(
      (memory) => memory.memoryType === memoryType && memory.content.includes(keyword)
    );

    console.log(
      JSON.stringify({
        result: relevantMemories.map((memory) => ({
          content: memory.content,
          timestamp: memory.timestamp,
        })),
      })
    );
  } catch (error) {
    console.error("Error accessing or filtering memory:", error);
  }
};

analyzeCitations(__params);