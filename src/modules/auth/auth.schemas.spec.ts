import { loginSchema, signupSchema } from './auth.schemas.js';

const valid = {
  email: 'test@example.com',
  password: 'correct-horse',
  displayName: 'Tester',
};

// The messages of every problem, keyed by field.
function problems(result: ReturnType<typeof signupSchema.safeParse>) {
  return result.error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
}

describe('signupSchema', () => {
  it('trims and lowercases the email, and trims the display name', () => {
    const result = signupSchema.parse({
      ...valid,
      email: '  Test@Example.COM ',
      displayName: ' Tester ',
    });
    expect(result.email).toBe('test@example.com');
    expect(result.displayName).toBe('Tester');
  });

  it('keeps spaces in the password', () => {
    expect(
      signupSchema.parse({ ...valid, password: ' pass word ' }).password,
    ).toBe(' pass word ');
  });

  it.each([
    [{ email: 'not-an-email' }, 'email: must be a valid email'],
    [{ password: 'short' }, 'password: must be at least 8 characters'],
    [{ password: 'x'.repeat(129) }, 'password: must be at most 128 characters'],
    [{ displayName: '   ' }, 'displayName: is required'],
    [
      { displayName: 'x'.repeat(41) },
      'displayName: must be at most 40 characters',
    ],
  ])('rejects %o', (override, expected) => {
    expect(problems(signupSchema.safeParse({ ...valid, ...override }))).toEqual(
      [expected],
    );
  });

  it('reports every missing field', () => {
    expect(problems(signupSchema.safeParse({}))).toEqual([
      'email: is required',
      'password: is required',
      'displayName: is required',
    ]);
  });
});

describe('loginSchema', () => {
  it('accepts a short password, so it reveals nothing about the rules', () => {
    expect(
      loginSchema.safeParse({ email: 'test@example.com', password: 'x' })
        .success,
    ).toBe(true);
  });
});
