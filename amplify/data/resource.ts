import { a, defineData, type ClientSchema } from '@aws-amplify/backend';
import { analyzer } from '../functions/analyzer/resource';

const schema = a.schema({
  // Anonymous numbers only. No letter text, no names, no file names.
  Metric: a
    .model({
      docType: a.string().required(),
      gradeBefore: a.float().required(),
      gradeAfter: a.float().required(),
      deadlineCount: a.integer().required(),
      language: a.string().required(),
    })
    .authorization((allow) => [allow.guest().to(['create', 'read'])]),

  // action = 'analyze' (key or text, plus language) | 'speak' (text, language)
  letterwise: a
    .query()
    .arguments({
      action: a.string().required(),
      key: a.string(),
      text: a.string(),
      language: a.string(),
    })
    .returns(a.string())
    .handler(a.handler.function(analyzer))
    .authorization((allow) => [allow.guest()]),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: { defaultAuthorizationMode: 'identityPool' },
});
