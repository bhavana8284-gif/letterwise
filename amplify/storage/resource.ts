import { defineStorage } from '@aws-amplify/backend';

// Guests can upload only. The analyzer function reads the file; nobody can list or download it.
export const storage = defineStorage({
  name: 'letterwiseUploads',
  access: (allow) => ({
    'uploads/*': [allow.guest.to(['write'])],
  }),
});
