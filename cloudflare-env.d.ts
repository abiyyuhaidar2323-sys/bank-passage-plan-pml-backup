declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    CLS_VMS_USER?: string;
    CLS_VMS_PASSWORD?: string;
    CLS_VMS_VESSELS?: string;
    AISSTREAM_API_KEY?: string;
    PML_FLEET_USERS?: string;
    PML_VOYAGE_ADMIN_EMAIL?: string;
    PML_FLEET_MAPPING?: string;
    PML_FLEET_MAX_HOURS?: string;
    PML_FLEET_BATCH_SIZE?: string;
    SITE_ORIGIN?: string;
  }
}
