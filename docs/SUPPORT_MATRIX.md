# Support matrix

Reference backend: **`floci/floci:2.8.0`** (released 2026-12-31, linux/amd64 and linux/arm64, MIT).
Upgrade the tag only together with a full test run.

Statuses: **Supported**, **Partial**, **Unsupported**. An operation is listed only after an
integration test has exercised it against the pinned image. Floci's own documentation is not evidence.

| Service | Operation    | Status    | Notes                                                                                                                                                                                      |
| ------- | ------------ | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| S3      | ListBuckets  | Supported | Paged. Floci includes bucket regions only when a page size, prefix or token is sent, so AWSome always sends a page size.                                                                   |
| S3      | CreateBucket | Supported | Floci accepts names AWS refuses, such as `Bad_Name`. AWSome validates names itself. Creating a bucket you already own succeeds in us-east-1 and gives `BucketAlreadyOwnedByYou` elsewhere. |
| S3      | DeleteBucket | Supported | Must use the bucket's own region, otherwise `PermanentRedirect`.                                                                                                                           |

Evidence: `apps/server/src/services/s3/s3.integration.test.ts`.
