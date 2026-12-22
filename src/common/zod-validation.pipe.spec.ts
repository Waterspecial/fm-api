import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const pipe = new ZodValidationPipe(
  z.object({ name: z.string().trim(), password: z.string().min(8) }),
);

// Runs the pipe and returns the 400's body.
function errorBody(value: unknown) {
  try {
    pipe.transform(value);
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    return (error as BadRequestException).getResponse();
  }
  throw new Error('expected the pipe to throw');
}

describe('ZodValidationPipe', () => {
  it('returns the parsed value', () => {
    expect(pipe.transform({ name: ' Bo ', password: '12345678' })).toEqual({
      name: 'Bo',
      password: '12345678',
    });
  });

  it('throws 400 listing every bad field', () => {
    expect(errorBody({ password: 'short' })).toEqual({
      statusCode: 400,
      message: 'Invalid request body',
      error: 'Bad Request',
      errors: [
        { field: 'name', message: expect.any(String) },
        { field: 'password', message: expect.any(String) },
      ],
    });
  });

  it('never echoes the input back', () => {
    const body = JSON.stringify(errorBody({ name: 'Bo', password: 'secret1' }));
    expect(body).not.toContain('secret1');
  });
});
