import type { ConfigService } from '../../config/config.service.js';
import { Explainer } from './explainer.js';

const parse = vi.fn();

vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    messages = { parse };
  },
}));

const explainer = (apiKey?: string) =>
  new Explainer({
    env: { ANTHROPIC_API_KEY: apiKey, ANTHROPIC_MODEL: 'test-model' },
  } as ConfigService);

const captain = {
  captain: { name: 'Haaland', expectedPoints: 7 },
  viceCaptain: { name: 'Saka' },
};

describe('Explainer', () => {
  beforeEach(() => {
    parse.mockReset();
  });

  it('uses a template with no key', async () => {
    const result = await explainer().explain('captain', captain);

    expect(result).toEqual({
      text: expect.stringContaining('Haaland'),
      final: true,
    });
    expect(parse).not.toHaveBeenCalled();
  });

  it('returns the model sentence', async () => {
    parse.mockResolvedValue({
      stop_reason: 'end_turn',
      parsed_output: { explanation: 'Captain Haaland.' },
    });

    await expect(explainer('k').explain('captain', captain)).resolves.toEqual({
      text: 'Captain Haaland.',
      final: true,
    });
  });

  it.each([
    ['the call fails', () => parse.mockRejectedValue(new Error('down'))],
    ['it refuses', () => parse.mockResolvedValue({ stop_reason: 'refusal' })],
  ])('falls back when %s', async (_name, arrange) => {
    arrange();

    const result = await explainer('k').explain('captain', captain);

    expect(result.final).toBe(false);
    expect(result.text).toContain('Haaland');
  });
});
