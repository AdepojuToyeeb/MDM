import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { SendEmailOptions } from '../../common/types/email.types.js';


@Injectable()
export class EmailService implements OnModuleDestroy {
  private readonly client: SESv2Client;
  private readonly fromEmail: string;

  constructor(configService: ConfigService) {
    this.client = new SESv2Client({
      region: configService.getOrThrow<string>('AWS_REGION'),
    });

    this.fromEmail = configService.getOrThrow<string>('EMAIL_FROM');
  }

  async send(options: SendEmailOptions): Promise<string> {
    const command = new SendEmailCommand({
      FromEmailAddress: this.fromEmail,

      Destination: {
        ToAddresses: [options.to],
      },

      Content: {
        Simple: {
          Subject: {
            Data: options.subject,
            Charset: 'UTF-8',
          },
          Body: {
            Text: {
              Data: options.text,
              Charset: 'UTF-8',
            },
          },
        },
      },
    });

    const response = await this.client.send(command);

    if (!response.MessageId) {
      throw new Error('SES did not return a message ID');
    }

    return response.MessageId;
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
