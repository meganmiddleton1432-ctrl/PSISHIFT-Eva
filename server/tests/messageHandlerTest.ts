// TypeScript code for testing the MessageHandler class

import { MessageHandler, messageHandler } from '../utils/messageHandler';
import { logger } from '../utils/logger';

async function testMessageHandler(): Promise<void> {
  logger.info('Starting MessageHandler test');

  // Clear any existing messages
  messageHandler.clearMessages();

  // Add multiple test messages
  messageHandler.addMessage('Test message 1 - This is a test for multi-message sending.', 'test-target-1');
  messageHandler.addMessage('Test message 2 - Another test to verify functionality.', 'test-target-2');
  messageHandler.addMessage('Test message 3 - Final test message in the sequence.', 'test-target-3');

  logger.info(`Total messages queued: ${messageHandler.getMessageCount()}`);

  // Send all messages
  messageHandler.sendAllMessages();

  logger.info('MessageHandler test completed');
}

testMessageHandler().catch(err => {
  logger.error(`Error during MessageHandler test: ${err.message}`);
});
