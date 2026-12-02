import { defineAuth } from '@aws-amplify/backend';

// Guests use the identity pool, so nobody needs an account to try Letterwise.
export const auth = defineAuth({ loginWith: { email: true } });
