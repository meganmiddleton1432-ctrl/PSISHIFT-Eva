// TypeScript code to run a test for the MessageHandler

import { messageHandler } from '../utils/messageHandler';
import { logger } from '../utils/logger';

async function runMessageTest(): Promise<void> {
  logger.info('Running test for multi-message sending');

  // Clear any prior messages
  messageHandler.clearMessages();

  // Queue multiple test messages
  messageHandler.addMessage('Test 1: First message in the sequence.', 'test-target-1');
  messageHandler.addMessage('Test 2: Second message to confirm multi-send.', 'test-target-2');
  messageHandler.addMessage('Test 3: Third message to complete the test.', 'test-target-3');

  logger.info(`Messages queued for sending: ${messageHandler.getMessageCount()}`);

  // Send all queued messages
  messageHandler.sendAllMessages();

  logger.info('Multi-message sending test completed');
}

runMessageTest().catch(err => {
  logger.error(`Error during multi-message test: ${err.message}`);
});
