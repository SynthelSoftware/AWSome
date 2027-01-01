# 3. S3 uploads and downloads stream through the server

**Context.** Files can be many gigabytes. The browser must not contact the emulator, and the server
must not hold whole files in memory.

**Decision.** Two routes sit beside the generic one: `POST /api/s3/objects/upload` and
`GET /api/s3/objects/download`. An upload is the raw request body, sent on in parts with
`@aws-sdk/lib-storage`. Part size grows with the file, because S3 allows 10,000 parts. The body must
match its stated length, so a broken upload is never stored. Cancelling removes stored parts.
Downloads are always attachments, so an object's HTML never runs in the console's origin.

**Alternatives.** Presigned URLs would make the browser contact the emulator. Multipart forms need
parsing and hide the file size. Writing our own multipart upload would repeat the SDK library.

**Consequences.** `MAX_UPLOAD_BYTES` limits each file, 5 GiB by default. Node's limit on total request
time is off, because large uploads can take longer. Uploads are not resumed after a failure.
