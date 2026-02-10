// TypeScript code for handling multiple message sending with chat segmentation

import { logger } from './logger';

interface Message {
  content: string;
  target?: string;
  chatId?: string;
}

export class MultiMessageHandler {
  private messages: Message[] = [];

  constructor() {
    logger.info('MultiMessageHandler initialized with chat segmentation support');
  }

  addMessage(content: string, target?: string, chatId?: string): void {
    this.messages.push({ content, target, chatId });
    logger.info(`Message added: ${content.slice(0, 50)}... for chat ${chatId || 'default'}`);
  }

  sendAllMessages(): void {
    if (this.messages.length === 0) {
      logger.warn('No messages to send');
      return;
    }

    // Group messages by chatId for segmentation
    const chatGroups: { [key: string]: Message[] } = {};
    this.messages.forEach(msg => {
      const chatKey = msg.chatId || 'default';
      if (!chatGroups[chatKey]) {
        chatGroups[chatKey] = [];
      }
      chatGroups[chatKey].push(msg);
    });

    // Send messages per chat group
    Object.entries(chatGroups).forEach(([chatId, msgs]) => {
      logger.info(`Sending ${msgs.length} message(s) to chat ${chatId}`);
      msgs.forEach((msg, index) => {
        logger.info(`Sending message ${index + 1}/${msgs.length} to ${msg.target || 'default target'} in chat ${chatId}: ${msg.content.slice(0, 50)}...`);
        // Placeholder for actual sending logic to platforms (Discord, Instagram, etc.)
      });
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

export const multiMessageHandler = new MultiMessageHandler();
