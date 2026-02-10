// TypeScript code for handling multiple message sending

import { logger } from './logger';

interface Message {
  content: string;
  target?: string;
}

export class MessageHandler {
  private messages: Message[] = [];

  constructor() {
    logger.info('MessageHandler initialized');
  }

  addMessage(content: string, target?: string): void {
    this.messages.push({ content, target });
    logger.info(`Message added: ${content.slice(0, 50)}...`);
  }

  sendAllMessages(): void {
    if (this.messages.length === 0) {
      logger.warn('No messages to send');
      return;
    }

    this.messages.forEach((msg, index) => {
      logger.info(`Sending message ${index + 1}/${this.messages.length} to ${msg.target || 'default target'}: ${msg.content.slice(0, 50)}...`);
      // Here, implement the actual sending logic to various platforms (Discord, Instagram, etc.)
      // This is a placeholder for the real implementation
    });

    this.messages = [];
    logger.info('All messages sent and cleared');
  }

  getMessageCount(): number {
    return this.messages.length;
  }

  clearMessages(): void {
    this.messages = [];
    logger.info('Message queue cleared');
  }
}

export const messageHandler = new MessageHandler();
