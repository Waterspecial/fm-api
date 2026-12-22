import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ConfigService } from '../../config/config.service.js';
import { type ExplanationType, templateFor } from './explanation-templates.js';

const outputSchema = z.object({ explanation: z.string().min(1).max(400) });

const SYSTEM = `You explain Fantasy Premier League recommendations.
Write one or two short sentences, readable in ten seconds.
Use only the numbers and player names in the data. Add no other facts about players, injuries or form.
Projections are estimates: never promise points.`;

export interface Explanation {
  text: string;
  /** False when the AI call failed, so it's tried again next time. */
  final: boolean;
}

/** Turns structured data into a sentence. Worker only; falls back to a template. */
@Injectable()
export class Explainer {
  private readonly logger = new Logger(Explainer.name);
  private readonly client: Anthropic | null;
  readonly model: string;

  constructor(config: ConfigService) {
    const { ANTHROPIC_API_KEY: apiKey, ANTHROPIC_MODEL } = config.env;
    this.client = apiKey
      ? new Anthropic({ apiKey, timeout: 20_000, maxRetries: 1 })
      : null;
    // Part of the cache key, so adding a key later replaces the templates.
    this.model = apiKey ? ANTHROPIC_MODEL : 'template';
  }

  async explain(type: ExplanationType, payload: object): Promise<Explanation> {
    const fallback = templateFor(type, payload);
    if (!this.client) return { text: fallback, final: true };

    try {
      const response = await this.client.messages.parse({
        model: this.model,
        max_tokens: 4_000,
        system: SYSTEM,
        messages: [
          {
            role: 'user',
            content: `Explain this ${type} recommendation:\n${JSON.stringify(payload)}`,
          },
        ],
        output_config: {
          effort: 'low',
          format: zodOutputFormat(outputSchema),
        },
      });
      // A refusal or a cut-off reply has nothing usable.
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
        throw new Error(`stop reason ${response.stop_reason}`);
      }
      return { text: response.parsed_output.explanation, final: true };
    } catch (error) {
      this.logger.warn(`Explanation failed: ${(error as Error).message}`);
      return { text: fallback, final: false };
    }
  }
}
