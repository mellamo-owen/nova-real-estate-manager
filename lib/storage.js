import { S3Client, HeadObjectCommand, DeleteObjectCommand, PutObjectCommand, GetObjectCommand, PutBucketCorsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

let client;
let corsReady = false;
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
    requestChecksumCalculation: "WHEN_REQUIRED",
    credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY }
  });
  return { client, bucket: process.env.NOVA_PROFILE_PHOTO_BUCKET };
}
export function profilePhotoKeyBelongsToSubject(key, subject) {
  return typeof key === "string" && key.startsWith(subject + "/") && !key.includes("..") && !key.startsWith("/") && key.length <= 300;
}
export function propertyPhotoKeyBelongsToSubject(key, subject) {
  return typeof key === "string" && key.startsWith(subject + "/properties/") && !key.includes("..") && !key.startsWith("/") && key.length <= 300;
}
async function ensureProfilePhotoCors(client, bucket) {
  if (corsReady) return;
  const origins = String(process.env.NOVA_PROFILE_PHOTO_ALLOWED_ORIGINS || "https://nova-real-estate-manager.vercel.app,https://nova-real-estate-manager-mickowen-khaseke-s-projects.vercel.app,https://nova-real-estate-manager-git-main-mickowen-khaseke-s-projects.vercel.app")
    .split(",").map(value => value.trim()).filter(Boolean);
  await client.send(new PutBucketCorsCommand({
    Bucket: bucket,
    CORSConfiguration: {
      CORSRules: [{
        AllowedOrigins: origins,
        AllowedMethods: ["GET","PUT","HEAD"],
        AllowedHeaders: ["*"],
        ExposeHeaders: ["ETag"],
        MaxAgeSeconds: 3600
      }]
    }
  }));
  corsReady = true;
}
export async function createProfilePhotoUpload(key, contentType) {
  const { client, bucket } = config();
  await ensureProfilePhotoCors(client, bucket);
  return getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), { expiresIn: 300 });
}
export async function createProfilePhotoDownload(key, expiresIn = 300) {
  const { client, bucket } = config();
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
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
