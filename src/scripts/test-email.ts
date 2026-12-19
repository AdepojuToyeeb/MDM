import 'reflect-metadata';

import { isEmail } from 'class-validator';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { EmailService } from '../modules/email/email.service.js';

async function main(): Promise<void> {
  const recipient = process.argv[2];
  if (!recipient || !isEmail(recipient)) {
    throw new Error('Usage: npm run email:test -- recipient@example.com');
  }

  const app = await NestFactory.createApplicationContext(AppModule);

  try {
    const emailService = app.get(EmailService);

    const messageId = await emailService.send({
      to: recipient,
      subject: 'NestJS MDM Email Test',
      text: 'Our MDM EmailService is working.',
    });

    console.log('Email accepted:', messageId);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error) {
    console.error('Email test failed:', error.name);
    console.error('Message:', error.message);
  } else {
    console.error('An unknown error occurred.');
  }

  process.exitCode = 1;
});
