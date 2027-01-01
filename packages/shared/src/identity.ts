/** The only place branding lives. Rename the application here. */
export const identity = {
  displayName: 'AWSome',
  packageName: '@synthelsoftware/awsome',
  logoText: 'AWSome',
  tagline: 'An unofficial local console for AWS emulators.',
  version: '0.1.0',
  repositoryUrl: 'https://github.com/SynthelSoftware/AWSome',
  /** Gets usage data after a user agreed. The key may be public. While empty, the setting is absent. */
  posthog: {
    host: 'https://eu.i.posthog.com',
    key: 'phc_oAs5ECPC2mGoQGfnUkSjMZh4WLXhnQRbNJmWkqworVKA' as string,
  },
} as const;
