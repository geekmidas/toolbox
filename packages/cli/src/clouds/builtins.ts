/** The clouds gkm ships, written the way a package's are. */

import {
	type AwsProvisioning,
	awsProvisioningCredentials,
} from '../providers/aws.js';
import {
	GOOGLE_PROVISIONING,
	type GoogleCredential,
	googleProvisioningCredentials,
} from '../providers/google/provisioning.js';
import { type Cloud, defineCloud } from './define';

export const awsCloud: Cloud<AwsProvisioning> = defineCloud({
	name: 'aws',
	credentials: (lookup) => awsProvisioningCredentials(lookup),
	ci: { oidc: { audience: 'sts.amazonaws.com' } },
	describe: {
		machine:
			'AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, AWS_PROFILE, or --profile <name>',
		ci: (stage) =>
			`the '${stage}' environment's role ` +
			'(AWS_ROLE_ARN, from gkm deploy:github), assumed before that step',
	},
});

export const googleCloud: Cloud<GoogleCredential> = defineCloud({
	name: 'google',
	credentials: (lookup) => googleProvisioningCredentials(lookup),
	ci: { oidc: {} },
	describe: {
		machine: GOOGLE_PROVISIONING.describe,
		ci: (stage) =>
			`the '${stage}' environment's Workload Identity provider ` +
			'(GCP_WORKLOAD_IDENTITY_PROVIDER and GCP_SERVICE_ACCOUNT, from ' +
			`gkm deploy:github --stage ${stage}), signed in to with ` +
			'google-github-actions/auth before that step',
	},
});

export const BUILTIN_CLOUDS: readonly Cloud[] = [awsCloud, googleCloud];
