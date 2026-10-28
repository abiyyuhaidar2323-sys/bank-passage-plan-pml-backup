declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    CLS_VMS_USER?: string;
    CLS_VMS_PASSWORD?: string;
    CLS_VMS_VESSELS?: string;
  }
}
