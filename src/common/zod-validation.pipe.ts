import { BadRequestException, PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** Checks a request body against a Zod schema: 400 with every problem, or the parsed value. */
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      // Only the field and the message: never echo the input (it may be a password).
      throw new BadRequestException({
        message: 'Invalid request body',
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return result.data;
  }
}
