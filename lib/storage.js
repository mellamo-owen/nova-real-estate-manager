import { S3Client, HeadObjectCommand, DeleteObjectCommand, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let client;
function config() {
  const required = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT_URL_S3", "AWS_REGION"];
  if (required.some((key) => !process.env[key]) || !process.env.NOVA_PROFILE_PHOTO_BUCKET) {
    const error = new Error("Private profile-photo storage is not configured.");
    error.status = 503;
    throw error;
  }
  if (!client) client = new S3Client({
    region: process.env.AWS_REGION,
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY }
  });
  return { client, bucket: process.env.NOVA_PROFILE_PHOTO_BUCKET };
}
export function profilePhotoKeyBelongsToSubject(key, subject) {
  return typeof key === "string" && key.startsWith(subject + "/") && !key.includes("..") && !key.startsWith("/") && key.length <= 300;
}
export async function createProfilePhotoUpload(key, contentType) {
  const { client, bucket } = config();
  return getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, Metadata: { purpose: "nova-profile-photo" } }), { expiresIn: 300 });
}
export async function createProfilePhotoDownload(key) {
  const { client, bucket } = config();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 300 });
}
export async function verifyProfilePhoto(key, expectedContentType) {
  const { client, bucket } = config();
  const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(result.ContentType) || result.ContentType !== expectedContentType || !Number.isFinite(result.ContentLength) || result.ContentLength < 1 || result.ContentLength > 5 * 1024 * 1024) {
    const error = new Error("The uploaded profile photo is invalid. Choose a JPG, PNG or WebP image under 5 MB.");
    error.status = 400;
    throw error;
  }
  return true;
}
export async function deleteProfilePhoto(key) {
  const { client, bucket } = config();
  await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
}
