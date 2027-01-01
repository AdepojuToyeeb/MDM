import Joi from 'joi';

const enrollmentName = (human: string, fallback: string) =>
  Joi.string()
    .pattern(/^[a-zA-Z0-9._:-]{1,128}$/)
    .invalid(Joi.ref(human))
    .default(fallback);

export const cliEnvValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),

  PORT: Joi.number().port().default(3000),

  DB_HOST: Joi.string().required(),

  DB_PORT: Joi.number().port().required(),

  DB_USERNAME: Joi.string().required(),

  DB_PASSWORD: Joi.string().required(),

  DB_DATABASE: Joi.string().required(),

  AWS_REGION: Joi.string().required(),

  EMAIL_FROM: Joi.string().email().required(),

  APP_WEB_URL: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .required(),

  JWT_SECRET: Joi.string().hex().length(64).required(),

  JWT_ISSUER: Joi.string().required(),

  JWT_AUDIENCE: Joi.string().required(),
});

export const envValidationSchema = cliEnvValidationSchema
  .keys({
    AGENT_AUTH_ENABLED: Joi.boolean().default(false),
    DEVICE_JWT_SECRET: Joi.string().allow('').default(''),
    DEVICE_JWT_ISSUER: enrollmentName('JWT_ISSUER', 'mdm-device-auth'),
    DEVICE_JWT_AUDIENCE: enrollmentName('JWT_AUDIENCE', 'mdm-device'),
    OWNERSHIP_DIGEST_KEYS: Joi.string().allow('').default(''),
    AGENT_ENROLLMENT_ENABLED: Joi.boolean().default(false),
    ENROLLMENT_JWT_SECRET: Joi.string().allow('').default(''),
    ENROLLMENT_JWT_ISSUER: enrollmentName('JWT_ISSUER', 'mdm-agent-enrollment'),
    ENROLLMENT_JWT_AUDIENCE: enrollmentName('JWT_AUDIENCE', 'mdm-enrollment'),
  })
  .custom((env, helpers) => {
    if (env.AGENT_ENROLLMENT_ENABLED) {
      if (
        !/^[0-9a-f]{64}$/i.test(env.ENROLLMENT_JWT_SECRET) ||
        env.ENROLLMENT_JWT_SECRET.toLowerCase() === env.JWT_SECRET.toLowerCase()
      )
        return helpers.error('enrollment.signing');
      if (env.ENROLLMENT_JWT_ISSUER === env.JWT_ISSUER)
        return helpers.error('enrollment.issuer');
      if (env.ENROLLMENT_JWT_AUDIENCE === env.JWT_AUDIENCE)
        return helpers.error('enrollment.audience');
    }
    if (
      !validOwnershipKeys(
        env.OWNERSHIP_DIGEST_KEYS,
        env.JWT_SECRET,
        env.ENROLLMENT_JWT_SECRET,
        env.AGENT_ENROLLMENT_ENABLED,
      )
    )
      return helpers.error('enrollment.ownership');
    if (env.AGENT_AUTH_ENABLED || env.DEVICE_JWT_SECRET) {
      const key = env.DEVICE_JWT_SECRET.toLowerCase();
      if (
        !/^[0-9a-f]{64}$/.test(key) ||
        [
          env.JWT_SECRET,
          env.ENROLLMENT_JWT_SECRET,
          ...env.OWNERSHIP_DIGEST_KEYS.split(',').map(
            (p: string) => p.split(':')[1],
          ),
        ].some((k) => k?.toLowerCase() === key)
      )
        return helpers.error('device.key');
      if (
        [env.JWT_ISSUER, env.ENROLLMENT_JWT_ISSUER].includes(
          env.DEVICE_JWT_ISSUER,
        ) ||
        [env.JWT_AUDIENCE, env.ENROLLMENT_JWT_AUDIENCE].includes(
          env.DEVICE_JWT_AUDIENCE,
        )
      )
        return helpers.error('device.profile');
    }
    return env;
  })
  .messages({
    'device.key':
      'DEVICE_JWT_SECRET requires an independent 64-character hexadecimal key',
    'device.profile':
      'DEVICE_JWT_ISSUER and DEVICE_JWT_AUDIENCE must differ from human and enrollment profiles',
    'enrollment.signing':
      'ENROLLMENT_JWT_SECRET must be 64 hex characters and distinct from JWT_SECRET',
    'enrollment.issuer': 'ENROLLMENT_JWT_ISSUER must differ from JWT_ISSUER',
    'enrollment.audience':
      'ENROLLMENT_JWT_AUDIENCE must differ from JWT_AUDIENCE',
    'enrollment.ownership':
      'OWNERSHIP_DIGEST_KEYS requires 1–16 comma-separated version:key pairs (example 1:<64 hex characters>). Use unique positive versions and independent keys distinct from both JWT secrets.',
  });

export function validOwnershipKeys(
  input: string,
  human: string,
  enrollment: string,
  enabled: boolean,
) {
  if (!input) return !enabled;
  const versions = new Set<string>(),
    keys = new Set([human.toLowerCase(), enrollment.toLowerCase()]);
  const pairs = input.toLowerCase().split(',');
  return (
    pairs.length <= 16 &&
    pairs.every((pair) => {
      if (!/^[1-9][0-9]{0,8}:[a-f0-9]{64}$/.test(pair)) return false;
      const [version, key] = pair.split(':');
      if (versions.has(version) || keys.has(key)) return false;
      versions.add(version);
      keys.add(key);
      return true;
    })
  );
}
