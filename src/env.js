import { defineEnvVars as define } from '@sveltejs/kit/env';

export const variables = define({
  PUBLIC_APP_NAME: { public: true, static: true },
  PUBLIC_APP_HOST: { public: true, static: true }
});
