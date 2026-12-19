import Joi from 'joi';

export const envValidationSchema = Joi.object({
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
