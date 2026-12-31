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
    AGENT_ENROLLMENT_ENABLED: Joi.boolean().default(false),
    ENROLLMENT_JWT_SECRET: Joi.string().allow('').default(''),
    ENROLLMENT_JWT_ISSUER: enrollmentName('JWT_ISSUER', 'mdm-agent-enrollment'),
    ENROLLMENT_JWT_AUDIENCE: enrollmentName('JWT_AUDIENCE', 'mdm-enrollment'),
  })
  .custom((env, helpers) => {
    if (
      env.AGENT_ENROLLMENT_ENABLED &&
      (!/^[0-9a-f]{64}$/i.test(env.ENROLLMENT_JWT_SECRET) ||
        env.ENROLLMENT_JWT_SECRET.toLowerCase() ===
          env.JWT_SECRET.toLowerCase() ||
        env.ENROLLMENT_JWT_ISSUER === env.JWT_ISSUER ||
        env.ENROLLMENT_JWT_AUDIENCE === env.JWT_AUDIENCE)
    )
      return helpers.error('any.invalid');
    return env;
  })
  .messages({
    'any.invalid':
      'Agent enrollment requires an independent 64-hex signing key, issuer and audience',
  });
