import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Config } from "./config.js";

export interface Storage {
  presignPut(key: string, contentType: string, size: number): Promise<string>;
  presignGet(key: string): Promise<string>;
}

const PUT_SECONDS = 5 * 60;
const GET_SECONDS = 60 * 60;

export function createStorage({ accountId, accessKeyId, secretAccessKey, bucket }: Config["r2"]): Storage {
  const client = new S3Client({
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    region: "auto",
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    // Otherwise the SDK puts a checksum of an empty body into presigned PUT URLs.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return {
    presignPut: (key, contentType, size) =>
      getSignedUrl(
        client,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }),
        // Signed, so R2 refuses an upload of another type or size.
        { expiresIn: PUT_SECONDS, signableHeaders: new Set(["content-type", "content-length"]) },
      ),
    presignGet: (key) =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: GET_SECONDS,
      }),
  };
}
