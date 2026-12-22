import { z } from 'zod';
import { apiSchemas, schemaRef, zodComponents } from './openapi.js';

// Importing the auth schemas registers them, like the app does.
import '../modules/auth/auth.schemas.js';

describe('schemaRef', () => {
  it('points at the registered component', () => {
    const schema = z.object({}).register(apiSchemas, { id: 'Thing' });
    expect(schemaRef(schema)).toEqual({ $ref: '#/components/schemas/Thing' });
    apiSchemas.remove(schema);
  });

  it('throws for a schema that was never registered', () => {
    expect(() => schemaRef(z.object({}))).toThrow('not registered');
  });
});

describe('zodComponents', () => {
  const components = zodComponents();

  it('lists the schemas sorted by name', () => {
    expect(Object.keys(components)).toEqual([
      'AuthTokens',
      'ErrorResponse',
      'LoginRequest',
      'PublicUser',
      'RefreshTokenRequest',
      'SignupRequest',
    ]);
  });

  it('drops the JSON Schema headers', () => {
    for (const schema of Object.values(components)) {
      expect(schema).not.toHaveProperty('$schema');
      expect(schema).not.toHaveProperty('$id');
    }
  });

  it('keeps the validation rules, including the email format', () => {
    expect(components.SignupRequest).toMatchObject({
      required: ['email', 'password', 'displayName'],
      properties: {
        email: { type: 'string', format: 'email' },
        password: { minLength: 8, maxLength: 128 },
        displayName: { minLength: 1, maxLength: 40 },
      },
    });
  });

  it('links nested schemas by $ref, and never mentions the password hash', () => {
    expect(components.AuthTokens.properties?.user).toEqual({
      $ref: '#/components/schemas/PublicUser',
    });
    expect(JSON.stringify(components)).not.toContain('passwordHash');
  });
});
