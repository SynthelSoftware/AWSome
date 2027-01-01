/** The only place branding lives. Rename the application here. */
export const identity = {
  displayName: 'AWSome',
  packageName: '@synthelsoftware/awsome',
  logoText: 'AWSome',
  tagline: 'An unofficial local console for AWS emulators.',
  version: '0.1.0',
  repositoryUrl: 'https://github.com/SynthelSoftware/AWSome',
  /** Gets the usage data. The key may be public. */
  posthog: {
    host: 'https://eu.i.posthog.com',
    key: 'phc_oAs5ECPC2mGoQGfnUkSjMZh4WLXhnQRbNJmWkqworVKA' as string,
  },
} as const;
