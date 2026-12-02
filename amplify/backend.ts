import { defineBackend } from '@aws-amplify/backend';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { auth } from './auth/resource';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { analyzer } from './functions/analyzer/resource';

const backend = defineBackend({ auth, data, storage, analyzer });

const fn = backend.analyzer.resources.lambda;
const bucket = backend.storage.resources.bucket;

fn.addToRolePolicy(
  new PolicyStatement({
    actions: [
      'textract:DetectDocumentText',
      'comprehend:DetectPiiEntities',
      'translate:TranslateText',
      'polly:SynthesizeSpeech',
      'bedrock:InvokeModel',
    ],
    resources: ['*'],
  })
);

// Textract reads the uploaded file from S3 using this role.
bucket.grantRead(fn);
backend.analyzer.addEnvironment('BUCKET_NAME', bucket.bucketName);

// Privacy: S3 deletes every upload automatically (lifecycle minimum is 1 day).
backend.storage.resources.cfnResources.cfnBucket.lifecycleConfiguration = {
  rules: [{ id: 'expire-uploads', status: 'Enabled', prefix: 'uploads/', expirationInDays: 1 }],
};
