variable "project_id" {
  description = "GCP Project ID (staging uses float-personal-finance; prod uses a separate project)."
  type        = string
  default     = "float-personal-finance"
}

variable "region" {
  description = "Primary GCP region for Cloud Run, Cloud SQL, Artifact Registry, and buckets."
  type        = string
  default     = "asia-south1"
}

variable "environment" {
  description = "Deployment environment (staging or production)."
  type        = string
  default     = "staging"

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}

variable "db_tier" {
  description = "Cloud SQL Enterprise PostgreSQL 17 machine preset."
  type        = string
  default     = "db-custom-1-3840"
}

variable "db_disk_size_gb" {
  description = "Cloud SQL initial SSD disk size in GB (autoresize enabled)."
  type        = number
  default     = 20
}

variable "db_deletion_protection" {
  description = "Prevent accidental Cloud SQL deletion."
  type        = bool
  default     = true
}

variable "api_image" {
  description = "Artifact Registry image URI for Float API and Worker/Migrate jobs."
  type        = string
  default     = "asia-south1-docker.pkg.dev/float-personal-finance/float/api:latest"
}

variable "web_image" {
  description = "Artifact Registry image URI for Float Web."
  type        = string
  default     = "asia-south1-docker.pkg.dev/float-personal-finance/float/web:latest"
}

variable "allowed_hosts" {
  description = "Comma-separated PFA_ALLOWED_HOSTS allowlist (set exact *.run.app host after first deploy)."
  type        = string
  default     = "localhost,127.0.0.1"
}

variable "cors_allowed_origins" {
  description = "Comma-separated PFA_CORS_ALLOWED_ORIGINS allowlist (set exact web run.app origin after first deploy)."
  type        = string
  default     = "https://localhost:3000"
}

variable "trusted_proxy_hosts" {
  description = "Comma-separated PFA_TRUSTED_PROXY_HOSTS for Cloud Run reverse proxy."
  type        = string
  default     = "127.0.0.1,::1,10.0.0.0/8,169.254.0.0/16"
}

variable "min_supported_app_version" {
  description = "Minimum supported mobile app version before HTTP 426."
  type        = string
  default     = "1.0.0"
}

variable "latest_app_version" {
  description = "Latest mobile app version."
  type        = string
  default     = "1.0.0"
}

variable "app_update_url" {
  description = "Store/update URL returned on HTTP 426."
  type        = string
  default     = "https://float.money/update"
}

variable "github_repository" {
  description = "GitHub owner/repo allowed to authenticate via Workload Identity Federation."
  type        = string
  default     = "ethicalanp/Float-Your-Personal-Finance-Agent"
}

variable "alert_notification_email" {
  description = "Optional email for Cloud Monitoring alert notifications (empty skips channel)."
  type        = string
  default     = ""
}

variable "billing_account_id" {
  description = "Optional GCP Billing Account ID for budget alerts (empty skips budget resource)."
  type        = string
  default     = ""
}

variable "budget_amount_inr" {
  description = "Monthly budget threshold in INR for Cloud Billing alert."
  type        = number
  default     = 5000
}
